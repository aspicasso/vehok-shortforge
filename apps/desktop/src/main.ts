/**
 * ShortForge Desktop (Electron main process)
 *
 * หน้าจอ (apps/desktop-ui → studio.html) คุยกับเครื่องตัดต่อผ่าน IPC ใน preload
 * ขั้นตอน: 1 หาไฟล์ตอน → 2 AI แต่งบท Short → 3 เลือกเรื่อง → 4 เจนเสียง → 5 ตัดต่อ
 *
 * ทุกไฟล์ที่โปรแกรมสร้างอยู่ใน <โฟลเดอร์ตอน>\ShortForge\ ไม่เขียนทับไฟล์ของห้องอื่น
 * API key เข้ารหัสด้วย safeStorage (Windows DPAPI) เก็บใน userData ไม่ส่งกลับไปที่หน้าจอ
 */
import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { scanEpisode, type Episode } from '../../../packages/pipeline/src/episode.ts';
import { resolveFont } from '../../../packages/pipeline/src/fonts.ts';
import { indexVideo, type MediaIndex } from '../../../packages/pipeline/src/indexer.ts';
import { run, setFfmpegPaths, FFMPEG } from '../../../packages/pipeline/src/proc.ts';
import { probe } from '../../../packages/pipeline/src/probe.ts';
import { renderBlueprint } from '../../../packages/pipeline/src/render.ts';
import { buildShortBlueprint } from '../../../packages/pipeline/src/shortbuild.ts';
import { generateVoice, listVoices, type TtsProvider } from '../../../packages/pipeline/src/tts.ts';
import { writeShorts, WRITER_MODEL } from '../../../packages/pipeline/src/writer.ts';

// ---------------- ตั้งค่า ----------------

interface Settings {
  assetsDir: string;
  logo: string;
  background: string;
  specFile: string;
  ffmpeg: string;
  subtitleFont: string;
  tts: { provider: TtsProvider; googleVoice: string; googleRate: number; elevenVoice: string; elevenModel: string };
  lastEpisode: string;
}

type SecretName = 'claude' | 'google' | 'elevenlabs';

const DEFAULTS: Settings = {
  assetsDir: '',
  logo: '',
  background: '',
  specFile: '',
  ffmpeg: '',
  subtitleFont: 'Sarabun',
  tts: { provider: 'google', googleVoice: '', googleRate: 1, elevenVoice: '', elevenModel: 'eleven_v3' },
  lastEpisode: '',
};

const userFile = (name: string) => join(app.getPath('userData'), name);

async function loadSettings(): Promise<Settings> {
  try {
    const s = JSON.parse(await readFile(userFile('settings.json'), 'utf8')) as Partial<Settings>;
    return { ...DEFAULTS, ...s, tts: { ...DEFAULTS.tts, ...(s.tts ?? {}) } };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

async function saveSettings(s: Settings) {
  await mkdir(app.getPath('userData'), { recursive: true });
  await writeFile(userFile('settings.json'), JSON.stringify(s, null, 2), 'utf8');
  setFfmpegPaths(s.ffmpeg || null);
}

async function loadSecrets(): Promise<Partial<Record<SecretName, string>>> {
  try {
    const buf = await readFile(userFile('secrets.bin'));
    return JSON.parse(safeStorage.decryptString(buf));
  } catch {
    return {};
  }
}

async function setSecret(name: SecretName, value: string) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('เครื่องนี้เข้ารหัส key ไม่ได้ จึงไม่บันทึก');
  const all = await loadSecrets();
  if (value.trim()) all[name] = value.trim();
  else delete all[name];
  await writeFile(userFile('secrets.bin'), safeStorage.encryptString(JSON.stringify(all)));
}

async function secret(name: SecretName, label: string): Promise<string> {
  const v = (await loadSecrets())[name];
  if (!v) throw new Error(`ยังไม่ได้ใส่ ${label} ในหน้าตั้งค่า`);
  return v;
}

/** หาไฟล์ชุดกราฟิกในโฟลเดอร์ assets ถ้าผู้ใช้ยังไม่ได้เลือกเอง */
function assetPaths(s: Settings) {
  const inAssets = (re: RegExp) => {
    if (!s.assetsDir || !existsSync(s.assetsDir)) return '';
    const f = readdirSync(s.assetsDir).find((n) => re.test(n));
    return f ? join(s.assetsDir, f) : '';
  };
  return {
    background: s.background || inAssets(/_bg\.(jpe?g|png)$/i),
    logo: s.logo || inAssets(/^PS-Logo-Short\.png$/i),
    spec: s.specFile || inAssets(/Script Writer.*\.txt$/i),
  };
}

// ---------------- งาน (ส่งความคืบหน้าให้หน้าจอ) ----------------

let win: BrowserWindow | null = null;
const jobs = new Map<string, AbortController>();

function emit(job: string, data: Record<string, unknown>) {
  win?.webContents.send('job', { job, ...data });
}

async function runJob<T>(job: string, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ac = new AbortController();
  jobs.set(job, ac);
  emit(job, { state: 'running' });
  try {
    const out = await fn(ac.signal);
    emit(job, { state: 'done' });
    return out;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    emit(job, { state: 'error', message: msg });
    throw e;
  } finally {
    jobs.delete(job);
  }
}

/**
 * ดัชนีและไฟล์ทำงานชั่วคราวเก็บในแคชของเครื่องนี้ (ไม่เขียนลงโฟลเดอร์ตอน ซึ่งมักอยู่ใน Google Drive)
 * แยกตามคลิปไฟนอล: path + ขนาด + เวลาแก้ไข → ถ้าคลิปเปลี่ยนจะทำดัชนีใหม่เอง
 */
function localDirs(ep: Episode) {
  const st = ep.finalVideo && existsSync(ep.finalVideo) ? statSync(ep.finalVideo) : null;
  const key = createHash('sha1').update(`${ep.finalVideo}|${st?.size}|${st?.mtimeMs}`).digest('hex').slice(0, 12);
  const root = join(app.getPath('userData'), 'cache', `${ep.code}-${key}`);
  return { index: join(root, 'index'), work: join(root, 'work') };
}

const indexFile = (ep: Episode) => join(localDirs(ep).index, 'index.json');

async function loadIndex(ep: Episode): Promise<MediaIndex | null> {
  try {
    const idx = JSON.parse(await readFile(indexFile(ep), 'utf8')) as MediaIndex;
    return idx.source === ep.finalVideo ? idx : null;
  } catch {
    return null;
  }
}

async function ensureIndex(ep: Episode, job: string): Promise<MediaIndex> {
  const have = await loadIndex(ep);
  if (have) return have;
  if (!ep.finalVideo) throw new Error('ไม่พบคลิปไฟนอลในโฟลเดอร์ตอน');
  emit(job, { stage: 'index', detail: 'ทำดัชนีคลิปไฟนอล (ครั้งแรกครั้งเดียว)' });
  const idx = await indexVideo(ep.finalVideo, {
    outDir: localDirs(ep).index,
    onProgress: (stage, detail) => emit(job, { stage: 'index', detail: `${stage}${detail ? ` · ${detail}` : ''}` }),
  });
  return idx;
}

async function episodeView(dir: string) {
  const ep = await scanEpisode(dir);
  const idx = await loadIndex(ep);
  const s = await loadSettings();
  s.lastEpisode = dir;
  await saveSettings(s);
  return { ...ep, indexed: !!idx, shotCount: idx?.shots.length ?? 0, durationMs: idx?.media.durationMs ?? null };
}

// ---------------- IPC ----------------

function handlers() {
  ipcMain.handle('settings:get', async () => {
    const s = await loadSettings();
    const keys = await loadSecrets();
    const a = assetPaths(s);
    let ffmpegOk = false;
    try {
      ffmpegOk = (await run(FFMPEG, ['-version'])).code === 0;
    } catch {
      ffmpegOk = false;
    }
    return {
      settings: s,
      resolved: a,
      keys: { claude: !!keys.claude, google: !!keys.google, elevenlabs: !!keys.elevenlabs },
      ffmpegOk,
      encryption: safeStorage.isEncryptionAvailable(),
      writerModel: WRITER_MODEL,
      version: app.getVersion(),
    };
  });
  ipcMain.handle('settings:set', async (_e, patch: Partial<Settings>) => {
    const s = await loadSettings();
    const next = { ...s, ...patch, tts: { ...s.tts, ...(patch.tts ?? {}) } };
    await saveSettings(next);
    return true;
  });
  ipcMain.handle('secret:set', async (_e, name: SecretName, value: string) => {
    if (!['claude', 'google', 'elevenlabs'].includes(name)) throw new Error('ชื่อ key ไม่ถูกต้อง');
    await setSecret(name, value);
    return true;
  });
  ipcMain.handle('dialog:folder', async (_e, title: string) => {
    const r = await dialog.showOpenDialog(win!, { title, properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('dialog:file', async (_e, title: string, ext: string[]) => {
    const r = await dialog.showOpenDialog(win!, { title, properties: ['openFile'], filters: [{ name: ext.join(', '), extensions: ext }] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('shell:open', (_e, p: string) => shell.openPath(p));
  ipcMain.handle('shell:show', (_e, p: string) => shell.showItemInFolder(p));
  ipcMain.handle('job:cancel', (_e, job: string) => jobs.get(job)?.abort());

  ipcMain.handle('episode:scan', (_e, dir: string) => episodeView(dir));

  ipcMain.handle('episode:index', async (_e, dir: string) =>
    runJob('index', async () => {
      const ep = await scanEpisode(dir);
      await ensureIndex(ep, 'index');
      return episodeView(dir);
    }),
  );

  ipcMain.handle('writer:run', async (_e, dir: string, opts: { count?: number; types?: string[]; note?: string }) =>
    runJob('writer', async (signal) => {
      const s = await loadSettings();
      const specFile = assetPaths(s).spec;
      if (!specFile || !existsSync(specFile)) throw new Error('ยังไม่ได้เลือกไฟล์กฎห้องเขียนบท (Script Writer HCBR) ในหน้าตั้งค่า');
      const apiKey = await secret('claude', 'Claude API key');
      const ep = await scanEpisode(dir);
      const index = await loadIndex(ep);
      emit('writer', { stage: 'write', detail: 'AI กำลังอ่านบทของตอนและแต่งบท Short' });
      const res = await writeShorts({
        apiKey,
        spec: await readFile(specFile, 'utf8'),
        episode: ep,
        index,
        ...opts,
        signal,
        onProgress: (p) => emit('writer', { stage: 'write', detail: `ได้ ${p.blocks} เรื่อง · ${p.chars.toLocaleString()} ตัวอักษร` }),
      });
      await mkdir(ep.out.script, { recursive: true });
      for (const sh of res.shorts) await writeFile(join(ep.out.script, `${sh.name}.txt`), sh.text, 'utf8');
      return { written: res.shorts.map((x) => x.name), notes: res.notes, usage: res.usage, episode: await episodeView(dir) };
    }),
  );

  ipcMain.handle('tts:voices', async (_e, provider: TtsProvider) =>
    listVoices(provider, await secret(provider === 'google' ? 'google' : 'elevenlabs', provider === 'google' ? 'Google Cloud API key' : 'ElevenLabs API key')),
  );

  ipcMain.handle('tts:run', async (_e, dir: string, names: string[]) =>
    runJob('tts', async (signal) => {
      const s = await loadSettings();
      const provider = s.tts.provider;
      const apiKey = await secret(provider === 'google' ? 'google' : 'elevenlabs', provider === 'google' ? 'Google Cloud API key' : 'ElevenLabs API key');
      const ep = await scanEpisode(dir);
      const out: { name: string; durationMs: number }[] = [];
      for (const [k, name] of names.entries()) {
        if (signal.aborted) throw new Error('ยกเลิกแล้ว');
        const sc = ep.scripts.find((x) => x.name === name);
        if (!sc) throw new Error(`ไม่พบบท ${name}`);
        const file = join(ep.out.voice, `${name}.wav`);
        const r = await generateVoice(
          {
            provider,
            apiKey,
            voice: provider === 'google' ? s.tts.googleVoice : s.tts.elevenVoice,
            speakingRate: s.tts.googleRate,
            model: s.tts.elevenModel,
          },
          sc.handoff.voice,
          file,
          (d, t) => emit('tts', { stage: 'tts', item: name, detail: `เรื่อง ${k + 1}/${names.length} · ย่อหน้า ${d}/${t}` }),
        );
        out.push({ name, durationMs: r.durationMs });
      }
      return { done: out, episode: await episodeView(dir) };
    }),
  );

  ipcMain.handle('render:run', async (_e, dir: string, names: string[]) =>
    runJob('render', async (signal) => {
      const s = await loadSettings();
      const a = assetPaths(s);
      if (!a.background || !existsSync(a.background)) throw new Error('ยังไม่ได้เลือกภาพพื้นหลัง (_bg.jpg) ในหน้าตั้งค่า');
      const fontDirs = s.assetsDir ? [s.assetsDir] : [];
      const font = resolveFont(s.subtitleFont || 'Sarabun', 'bold', fontDirs);
      const ep = await scanEpisode(dir);
      if (!ep.finalVideo) throw new Error('ไม่พบคลิปไฟนอลในโฟลเดอร์ตอน');
      const index = await ensureIndex(ep, 'render');
      const results: { name: string; out: string; warnings: string[]; durationMs: number; elapsedMs: number }[] = [];
      await mkdir(ep.out.video, { recursive: true });
      for (const [k, name] of names.entries()) {
        if (signal.aborted) throw new Error('ยกเลิกแล้ว');
        const sc = ep.scripts.find((x) => x.name === name);
        if (!sc) throw new Error(`ไม่พบบท ${name}`);
        if (!sc.voice) throw new Error(`${name} ยังไม่มีเสียงพากย์ (ทำขั้นที่ 4 ก่อน)`);
        emit('render', { stage: 'render', item: name, detail: `เรื่อง ${k + 1}/${names.length} · จับจังหวะเสียง` });
        const voiceMs = (await probe(sc.voice)).durationMs;
        const built = await buildShortBlueprint({
          handoff: sc.handoff,
          voiceFile: sc.voice,
          voiceMs,
          index,
          sourceFile: ep.finalVideo,
          subtitleFont: font,
          topic: ep.topic,
          projectId: ep.code.toLowerCase(),
        });
        await writeFile(join(ep.out.video, `${sc.id}.blueprint.json`), JSON.stringify(built.blueprint, null, 2), 'utf8');
        emit('render', { stage: 'render', item: name, detail: `เรื่อง ${k + 1}/${names.length} · เรนเดอร์` });
        const rep = await renderBlueprint(built.blueprint, {
          source: ep.finalVideo,
          voice: sc.voice,
          background: a.background,
          logo: a.logo && existsSync(a.logo) ? a.logo : undefined,
          out: join(ep.out.video, `${sc.id}.mp4`),
          workDir: join(localDirs(ep).work, sc.id),
          fontDirs,
          onProgress: (f) => emit('render', { stage: 'render', item: name, pct: f * 100, detail: `เรื่อง ${k + 1}/${names.length} · เรนเดอร์ ${Math.round(f * 100)}%` }),
        });
        results.push({ name, out: rep.out, warnings: [...built.warnings, ...rep.warnings], durationMs: rep.durationMs, elapsedMs: rep.elapsedMs });
        emit('render', { stage: 'rendered', item: name, out: rep.out });
      }
      return { results, episode: await episodeView(dir) };
    }),
  );
}

// ---------------- หน้าต่าง ----------------

async function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#080a0f',
    title: 'Vehok ShortForge',
    autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // หน้าเว็บภายนอกเปิดในเบราว์เซอร์ ไม่เปิดในโปรแกรม
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  const dev = process.env.SHORTFORGE_DEV_URL;
  if (dev) await win.loadURL(`${dev}/studio.html`);
  else await win.loadFile(join(__dirname, 'ui', 'studio.html'));
  if (!app.isPackaged && process.env.SHORTFORGE_AUTOTEST) void autotest(process.env.SHORTFORGE_AUTOTEST);
}

/**
 * ทดสอบหน้าจอแบบอัตโนมัติ (เฉพาะตอนพัฒนา ไม่มีในตัวติดตั้ง):
 * ไฟล์ JSON [{ "js": "...", "wait": 1000, "shot": "a.png" }] → รัน JS ในหน้าจอ รอ แล้วเก็บภาพหน้าจอ
 */
async function autotest(file: string) {
  const steps = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, '')) as { js?: string; wait?: number; shot?: string; until?: string; timeout?: number }[];
  const outDir = join(file, '..');
  const log: string[] = [];
  for (const s of steps) {
    try {
      if (s.js) log.push(`js → ${JSON.stringify(await win!.webContents.executeJavaScript(s.js, true))}`);
      if (s.until) {
        const t0 = Date.now();
        while (Date.now() - t0 < (s.timeout ?? 600000)) {
          if (await win!.webContents.executeJavaScript(s.until, true)) break;
          await new Promise((r) => setTimeout(r, 1000));
        }
        log.push(`until ${s.until} after ${Math.round((Date.now() - t0) / 1000)}s`);
      }
      if (s.wait) await new Promise((r) => setTimeout(r, s.wait));
      if (s.shot) await writeFile(join(outDir, s.shot), (await win!.webContents.capturePage()).toPNG());
    } catch (e) {
      log.push(`error: ${e instanceof Error ? e.message : e}`);
    }
  }
  await writeFile(join(outDir, 'autotest.log'), log.join('\n'), 'utf8');
}

app.whenReady().then(async () => {
  setFfmpegPaths((await loadSettings()).ffmpeg || null);
  handlers();
  await createWindow();
});
app.on('window-all-closed', () => app.quit());
