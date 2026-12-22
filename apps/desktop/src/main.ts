/**
 * ShortForge Desktop (Electron main process)
 *
 * หน้าจอ (apps/desktop-ui → studio.html) คุยกับเครื่องตัดต่อผ่าน IPC ใน preload
 * ขั้นตอน: 1 หาไฟล์ตอน → 2 AI แต่งบท Short → 3 เลือกเรื่อง → 4 เจนเสียง → 5 ตัดต่อ
 *
 * ทุกไฟล์ที่โปรแกรมสร้างอยู่ใน <โฟลเดอร์ตอน>\ShortForge\ ไม่เขียนทับไฟล์ของห้องอื่น
 * API key เข้ารหัสด้วย safeStorage (Windows DPAPI) เก็บใน userData ไม่ส่งกลับไปที่หน้าจอ
 */
import { app, BrowserWindow, dialog, ipcMain, net, safeStorage, shell } from 'electron';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { appendFile, mkdir, readFile, statfs, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';
import { readMeta, scanEpisode, writeMeta, type Episode, type Idea } from '../../../packages/pipeline/src/episode.ts';
import { resolveFont } from '../../../packages/pipeline/src/fonts.ts';
import { indexVideo, type MediaIndex } from '../../../packages/pipeline/src/indexer.ts';
import {
  CREDIT_COST,
  DEFAULT_CHARACTER,
  EXTRA_CHANNEL_THB,
  FORMULAS,
  IDEA_MODEL,
  MODEL_LABEL,
  planAllows,
  PLANS,
  type PlanId,
  type WriterModel,
} from '../../../packages/pipeline/src/plan.ts';
import { run, setFfmpegPaths, FFMPEG } from '../../../packages/pipeline/src/proc.ts';
import { probe } from '../../../packages/pipeline/src/probe.ts';
import { renderBlueprint } from '../../../packages/pipeline/src/render.ts';
import { buildShortBlueprint, type ShowOptions } from '../../../packages/pipeline/src/shortbuild.ts';
import { generateVoice, listVoices, previewVoice, type TtsProvider } from '../../../packages/pipeline/src/tts.ts';
import { listIdeas, writeShorts } from '../../../packages/pipeline/src/writer.ts';

// ---------------- ตั้งค่า ----------------

/** ช่องหนึ่งช่อง = ชุดกราฟิก + สูตรแต่ง + คาแรกเตอร์ */
interface Channel {
  id: string;
  name: string;
  assetsDir: string;
  logo: string;
  background: string;
  /** ไฟล์กฎของช่อง (Pro) ไม่ใส่ = สูตรมาตรฐานของโปรแกรม */
  specFile: string;
  /** คาแรกเตอร์ผู้เล่า (Pro) ไม่ใส่ = ค่าเริ่มต้น */
  character: string;
}

interface Settings {
  /** แพ็กเกจ: ตอนนี้สลับเองได้เพื่อทดสอบ (ยังไม่มีหลังบ้าน) */
  plan: PlanId;
  channels: Channel[];
  activeChannel: string;
  writerModel: WriterModel;
  show: ShowOptions;
  ffmpeg: string;
  subtitleFont: string;
  tts: { provider: TtsProvider; googleVoice: string; googleRate: number; elevenVoice: string; elevenModel: string };
  lastEpisode: string;
}

type SecretName = 'claude' | 'google' | 'elevenlabs';

const newChannel = (name: string): Channel => ({ id: randomUUID().slice(0, 8), name, assetsDir: '', logo: '', background: '', specFile: '', character: '' });

const DEFAULTS: Settings = {
  plan: 'basic',
  channels: [],
  activeChannel: '',
  writerModel: 'claude-sonnet-5-5',
  show: { subtitles: true, topicCard: true, cards: true, logo: true },
  ffmpeg: '',
  subtitleFont: 'Sarabun',
  tts: { provider: 'google', googleVoice: '', googleRate: 1, elevenVoice: '', elevenModel: 'eleven_v3' },
  lastEpisode: '',
};

const userFile = (name: string) => join(app.getPath('userData'), name);

async function loadSettings(): Promise<Settings> {
  let raw: Partial<Settings> & Partial<Channel> = {};
  try {
    raw = JSON.parse(await readFile(userFile('settings.json'), 'utf8'));
  } catch {
    /* ครั้งแรก */
  }
  const s: Settings = { ...structuredClone(DEFAULTS), ...raw, tts: { ...DEFAULTS.tts, ...(raw.tts ?? {}) }, show: { ...DEFAULTS.show, ...(raw.show ?? {}) } };
  if (!Array.isArray(s.channels) || s.channels.length === 0) {
    // ย้ายค่าจากรุ่นก่อน (ช่องเดียว เก็บแบบแบน)
    s.channels = [{ ...newChannel('ช่องของฉัน'), assetsDir: raw.assetsDir ?? '', logo: raw.logo ?? '', background: raw.background ?? '', specFile: raw.specFile ?? '' }];
  }
  if (!s.channels.some((c) => c.id === s.activeChannel)) s.activeChannel = s.channels[0].id;
  if (!PLANS[s.plan]) s.plan = 'basic';
  return s;
}

async function saveSettings(s: Settings) {
  await mkdir(app.getPath('userData'), { recursive: true });
  const { plan, channels, activeChannel, writerModel, show, ffmpeg, subtitleFont, tts, lastEpisode } = s;
  await writeFile(userFile('settings.json'), JSON.stringify({ plan, channels, activeChannel, writerModel, show, ffmpeg, subtitleFont, tts, lastEpisode }, null, 2), 'utf8');
  setFfmpegPaths(s.ffmpeg || null);
}

const activeChannel = (s: Settings) => s.channels.find((c) => c.id === s.activeChannel) ?? s.channels[0];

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

// ---------------- ชุดกราฟิกของช่อง ----------------

const IMAGE = /\.(png|jpe?g|webp)$/i;

/** สแกนโฟลเดอร์ชุดกราฟิกครั้งเดียว: เดาว่าไฟล์ไหนเป็นพื้นหลัง โลโก้ ไฟล์กฎ และนับฟอนต์ */
function scanAssets(dir: string) {
  const names = dir && existsSync(dir) ? readdirSync(dir).filter((n) => statSync(join(dir, n)).isFile()) : [];
  const images = names.filter((n) => IMAGE.test(n));
  const isLogo = (n: string) => /logo|โลโก้/i.test(n);
  const isBg = (n: string) => /bg|background|backdrop|พื้นหลัง/i.test(n);
  return {
    backgrounds: [...images.filter(isBg), ...images.filter((n) => !isBg(n) && !isLogo(n))].map((n) => join(dir, n)),
    // โลโก้ PNG มาก่อน (โปร่งใสได้)
    logos: images
      .filter((n) => isLogo(n) && !isBg(n))
      .sort((a, b) => Number(/\.png$/i.test(b)) - Number(/\.png$/i.test(a)))
      .map((n) => join(dir, n)),
    specs: names.filter((n) => /\.(txt|md)$/i.test(n) && /script writer|กฎ|สูตร|prompt/i.test(n)).map((n) => join(dir, n)),
    fonts: names.filter((n) => /\.(ttf|otf)$/i.test(n)).length,
  };
}

/** ไฟล์ที่ใช้จริงของช่อง: ที่ผู้ใช้เลือก → ที่สแกนเจอ */
function assetPaths(s: Settings) {
  const ch = activeChannel(s);
  const found = scanAssets(ch.assetsDir);
  const ok = (p: string) => (p && existsSync(p) ? p : '');
  const pro = PLANS[s.plan].customCharacter;
  return {
    channel: ch,
    found,
    background: ok(ch.background) || found.backgrounds[0] || '',
    logo: ok(ch.logo) || found.logos[0] || '',
    spec: pro ? ok(ch.specFile) || found.specs[0] || '' : '',
    character: (pro && ch.character.trim()) || DEFAULT_CHARACTER,
  };
}

// ---------------- เครดิต (นับในเครื่อง รอหลังบ้าน) ----------------

interface Ledger {
  month: string;
  used: number;
  log: { at: string; item: string; cost: number; model: string }[];
}

const thisMonth = () => new Date().toISOString().slice(0, 7);

async function loadLedger(): Promise<Ledger> {
  try {
    const l = JSON.parse(await readFile(userFile('credits.json'), 'utf8')) as Ledger;
    if (l.month === thisMonth()) return l;
  } catch {
    /* ยังไม่มี */
  }
  return { month: thisMonth(), used: 0, log: [] };
}

async function credits(s: Settings) {
  const l = await loadLedger();
  const total = PLANS[s.plan].monthlyCredits;
  return { month: l.month, total, used: l.used, remaining: Math.max(0, total - l.used), log: l.log.slice(-20).reverse() };
}

async function spend(item: string, cost: number, model: string) {
  const l = await loadLedger();
  l.used += cost;
  l.log.push({ at: new Date().toISOString(), item, cost, model });
  await writeFile(userFile('credits.json'), JSON.stringify(l, null, 2), 'utf8');
}

// ---------------- log ----------------

const logDir = () => join(app.getPath('userData'), 'logs');

async function log(line: string) {
  try {
    await mkdir(logDir(), { recursive: true });
    await appendFile(join(logDir(), 'shortforge.log'), `${new Date().toISOString()} ${line}\n`, 'utf8');
  } catch {
    /* เขียน log ไม่ได้ ไม่ต้องหยุดงาน */
  }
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
  const t0 = Date.now();
  void log(`[${job}] start`);
  try {
    const out = await fn(ac.signal);
    emit(job, { state: 'done' });
    void log(`[${job}] done ${Math.round((Date.now() - t0) / 1000)}s`);
    return out;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    emit(job, { state: 'error', message: msg });
    void log(`[${job}] error: ${msg.replace(/\s+/g, ' ')}`);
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
  if (!ep.finalVideo) throw new Error('ไม่พบวิดีโอในโฟลเดอร์ตอน');
  emit(job, { stage: 'index', detail: 'ทำดัชนีวิดีโอ (ครั้งแรกครั้งเดียว)' });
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

async function settingsView() {
  const s = await loadSettings();
  const keys = await loadSecrets();
  const a = assetPaths(s);
  let ffmpegOk = false;
  let ffmpegVersion = '';
  try {
    const r = await run(FFMPEG, ['-version']);
    ffmpegOk = r.code === 0;
    ffmpegVersion = /ffmpeg version (\S+)/.exec(r.stdout)?.[1] ?? '';
  } catch {
    ffmpegOk = false;
  }
  const plan = PLANS[s.plan];
  return {
    settings: s,
    channel: a.channel,
    found: a.found,
    resolved: { background: a.background, logo: a.logo, spec: a.spec, character: a.character },
    keys: { claude: !!keys.claude, google: !!keys.google, elevenlabs: !!keys.elevenlabs },
    ffmpegOk,
    ffmpegVersion,
    encryption: safeStorage.isEncryptionAvailable(),
    plan,
    plans: PLANS,
    formulas: FORMULAS.map((f) => ({ ...f, locked: !planAllows(s.plan, f.minPlan) })),
    creditCost: CREDIT_COST,
    modelLabel: MODEL_LABEL,
    ideaModel: IDEA_MODEL,
    writerModel: plan.models.includes(s.writerModel) ? s.writerModel : plan.models[0],
    extraChannelThb: EXTRA_CHANNEL_THB,
    defaultCharacter: DEFAULT_CHARACTER,
    credits: await credits(s),
    version: app.getVersion(),
    logDir: logDir(),
    packaged: app.isPackaged,
  };
}

async function systemInfo(dir?: string) {
  const cpus = os.cpus();
  const ramGb = os.totalmem() / 2 ** 30;
  const free = async (p: string) => {
    try {
      const st = await statfs(p);
      return (st.bavail * st.bsize) / 2 ** 30;
    } catch {
      return null;
    }
  };
  let gpu = '';
  try {
    const info = (await app.getGPUInfo('complete')) as { gpuDevice?: { active?: boolean; deviceString?: string; driverVendor?: string }[] };
    const d = info.gpuDevice?.find((x) => x.active) ?? info.gpuDevice?.[0];
    gpu = d?.deviceString || d?.driverVendor || '';
  } catch {
    gpu = '';
  }
  let nvenc = false;
  try {
    // ลองเข้ารหัสจริง 1 เฟรม: มีชื่อ encoder ใน ffmpeg ไม่ได้แปลว่าการ์ดจอใช้ได้
    nvenc = (await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=black:s=256x256:d=0.1', '-c:v', 'h264_nvenc', '-f', 'null', '-'])).code === 0;
  } catch {
    nvenc = false;
  }
  const cacheFreeGb = await free(app.getPath('userData'));
  const episodeFreeGb = dir ? await free(dir) : null;
  const cores = cpus.length;
  const issues: string[] = [];
  if (ramGb < 7.5) issues.push('แรมน้อยกว่า 8 GB ตัดต่อได้แต่ช้า');
  if (cores < 4) issues.push('ซีพียูน้อยกว่า 4 คอร์ เรนเดอร์จะช้า');
  if (cacheFreeGb !== null && cacheFreeGb < 5) issues.push('ที่ว่างในเครื่องเหลือน้อยกว่า 5 GB');
  if (episodeFreeGb !== null && episodeFreeGb < 2) issues.push('ที่ว่างในไดรฟ์ของตอนเหลือน้อยกว่า 2 GB');
  return {
    os: `${os.type() === 'Windows_NT' ? 'Windows' : os.type()} ${os.release()} (${os.arch()})`,
    cpu: cpus[0]?.model.trim() ?? '',
    cores,
    ramGb,
    gpu,
    nvenc,
    cacheFreeGb,
    episodeFreeGb,
    issues,
    ready: issues.length === 0,
  };
}

/** วัดความเร็วดาวน์โหลดคร่าวๆ: โหลดไฟล์ทดสอบ 10 MB จาก Cloudflare (ไม่ส่งข้อมูลของผู้ใช้) */
async function netSpeed() {
  const t0 = Date.now();
  const res = await net.fetch('https://speed.cloudflare.com/__down?bytes=10000000', { cache: 'no-store' });
  if (!res.ok || !res.body) throw new Error(`วัดความเร็วไม่ได้ (${res.status})`);
  const latencyMs = Date.now() - t0;
  let bytes = 0;
  const reader = res.body.getReader();
  const t1 = Date.now();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (Date.now() - t1 > 8000) {
      await reader.cancel();
      break;
    }
  }
  const sec = Math.max(0.05, (Date.now() - t1) / 1000);
  return { mbps: (bytes * 8) / 1e6 / sec, latencyMs };
}

function ttsSecret(provider: TtsProvider) {
  return secret(provider === 'google' ? 'google' : 'elevenlabs', provider === 'google' ? 'Google Cloud API key' : 'ElevenLabs API key');
}

function handlers() {
  ipcMain.handle('settings:get', () => settingsView());
  ipcMain.handle('settings:set', async (_e, patch: Partial<Settings>) => {
    const s = await loadSettings();
    const next: Settings = { ...s, ...patch, tts: { ...s.tts, ...(patch.tts ?? {}) }, show: { ...s.show, ...(patch.show ?? {}) }, channels: s.channels };
    if (!PLANS[next.plan]) next.plan = s.plan;
    if (!next.channels.some((c) => c.id === next.activeChannel)) next.activeChannel = s.activeChannel;
    await saveSettings(next);
    return true;
  });
  ipcMain.handle('channel:set', async (_e, id: string, patch: Partial<Channel>) => {
    const s = await loadSettings();
    const ch = s.channels.find((c) => c.id === id);
    if (!ch) throw new Error('ไม่พบช่องนี้');
    const movedAssets = patch.assetsDir !== undefined && patch.assetsDir !== ch.assetsDir;
    for (const k of ['name', 'assetsDir', 'logo', 'background', 'specFile', 'character'] as const) {
      if (typeof patch[k] === 'string') ch[k] = k === 'name' ? patch[k]!.trim() || ch.name : patch[k]!;
    }
    // เปลี่ยนโฟลเดอร์ชุดกราฟิก = สแกนใหม่ ล้างตัวเลือกเดิมที่ชี้ไปโฟลเดอร์เก่า
    if (movedAssets) Object.assign(ch, { background: '', logo: '', specFile: '' });
    await saveSettings(s);
    return true;
  });
  ipcMain.handle('channel:add', async (_e, name: string) => {
    const s = await loadSettings();
    if (s.channels.length >= PLANS[s.plan].channels) {
      throw new Error(`แพ็กเกจ ${PLANS[s.plan].name} มีได้ ${PLANS[s.plan].channels} ช่อง เพิ่มช่องได้ช่องละ ${EXTRA_CHANNEL_THB} บาทต่อเดือน`);
    }
    const ch = newChannel(String(name ?? '').trim() || `ช่อง ${s.channels.length + 1}`);
    s.channels.push(ch);
    s.activeChannel = ch.id;
    await saveSettings(s);
    return ch.id;
  });
  ipcMain.handle('channel:remove', async (_e, id: string) => {
    const s = await loadSettings();
    if (s.channels.length <= 1) throw new Error('ต้องมีอย่างน้อยหนึ่งช่อง');
    s.channels = s.channels.filter((c) => c.id !== id);
    if (s.activeChannel === id) s.activeChannel = s.channels[0].id;
    await saveSettings(s);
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
  ipcMain.handle('system:info', (_e, dir?: string) => systemInfo(dir));
  ipcMain.handle('system:net', () => netSpeed());

  /** อ่านไฟล์ภาพเป็น data URL ให้เครื่องมือตัดโลโก้ (canvas อ่าน file:// ตรงๆ แล้ว export ไม่ได้) */
  ipcMain.handle('image:read', async (_e, p: string) => {
    if (!IMAGE.test(p) || !existsSync(p)) throw new Error('ไม่ใช่ไฟล์ภาพ');
    if (statSync(p).size > 30 * 2 ** 20) throw new Error('ไฟล์ภาพใหญ่เกิน 30 MB');
    const mime = /\.png$/i.test(p) ? 'image/png' : /\.webp$/i.test(p) ? 'image/webp' : 'image/jpeg';
    return `data:${mime};base64,${(await readFile(p)).toString('base64')}`;
  });
  /** บันทึกภาพที่หน้าจอสร้าง (โลโก้ที่ตัดแล้ว หรือพื้นหลังจากเทมเพลต) ลงโฟลเดอร์ของโปรแกรม */
  ipcMain.handle('image:save', async (_e, kind: 'logo' | 'background', dataUrl: string) => {
    const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
    if (!m || !['logo', 'background'].includes(kind)) throw new Error('ข้อมูลภาพไม่ถูกต้อง');
    const bytes = Buffer.from(m[2], 'base64');
    if (bytes.length > 30 * 2 ** 20) throw new Error('ภาพใหญ่เกินไป');
    const dir = join(app.getPath('userData'), 'assets');
    await mkdir(dir, { recursive: true });
    const file = join(dir, `${kind}-${Date.now()}.${m[1] === 'png' ? 'png' : 'jpg'}`);
    await writeFile(file, bytes);
    return file;
  });

  ipcMain.handle('episode:scan', (_e, dir: string) => episodeView(dir));
  ipcMain.handle('episode:topic', async (_e, dir: string, topic: string) => {
    await writeMeta(dir, { topic: String(topic ?? '').trim().slice(0, 40), topicSource: 'user' });
    return episodeView(dir);
  });

  ipcMain.handle('episode:index', async (_e, dir: string) =>
    runJob('index', async () => {
      const ep = await scanEpisode(dir);
      await ensureIndex(ep, 'index');
      return episodeView(dir);
    }),
  );

  // จังหวะที่ 1: หาเรื่องแบบย่อ (ไม่หักเครดิต)
  ipcMain.handle('ideas:run', async (_e, dir: string, opts: { count?: number; types?: string[]; note?: string }) =>
    runJob('ideas', async (signal) => {
      const s = await loadSettings();
      const a = assetPaths(s);
      const plan = PLANS[s.plan];
      const apiKey = await secret('claude', 'Claude API key');
      const ep = await scanEpisode(dir);
      if (ep.sources.texts.length + ep.sources.subs.length === 0) throw new Error('โฟลเดอร์ตอนยังไม่มีไฟล์ข้อความ (.txt .md .srt) ให้ AI อ่าน');
      const allowed = FORMULAS.filter((f) => planAllows(s.plan, f.minPlan)).map((f) => f.name);
      const types = (opts.types ?? []).filter((t) => allowed.includes(t));
      emit('ideas', { stage: 'ideas', detail: 'AI กำลังอ่านข้อมูลของตอนและเสนอเรื่อง' });
      const res = await listIdeas({
        apiKey,
        spec: a.spec ? await readFile(a.spec, 'utf8') : null,
        character: a.character,
        episode: ep,
        index: await loadIndex(ep),
        count: opts.count ? Math.min(20, Math.max(1, Math.floor(opts.count))) : undefined,
        // ไม่เลือกประเภท = ใช้ได้ทุกประเภทที่แพ็กเกจนี้เปิด
        types: types.length ? types : allowed,
        note: plan.customNote ? opts.note?.trim() || undefined : undefined,
        signal,
      });
      const meta = await readMeta(dir);
      const stamp = Date.now().toString(36);
      const fresh: Idea[] = res.ideas.map((i, k) => ({ id: `${stamp}-${k + 1}`, ...i, type: allowed.includes(i.type) ? i.type : allowed[0], script: null }));
      const patch: Parameters<typeof writeMeta>[1] = { ideas: [...(meta.ideas ?? []), ...fresh] };
      if (res.topic && meta.topicSource !== 'user') Object.assign(patch, { topic: res.topic, topicSource: 'ai' });
      await writeMeta(dir, patch);
      return { added: fresh.map((i) => i.id), usage: res.usage, episode: await episodeView(dir) };
    }),
  );

  ipcMain.handle('ideas:remove', async (_e, dir: string, ids: string[]) => {
    const meta = await readMeta(dir);
    await writeMeta(dir, { ideas: (meta.ideas ?? []).filter((i) => !ids.includes(i.id) || i.script) });
    return episodeView(dir);
  });

  // จังหวะที่ 2: แต่งบทเต็มเฉพาะเรื่องที่เลือก หักเครดิตเมื่อได้บทของเรื่องนั้นแล้วเท่านั้น
  ipcMain.handle('writer:run', async (_e, dir: string, ideaIds: string[]) =>
    runJob('writer', async (signal) => {
      const s = await loadSettings();
      const a = assetPaths(s);
      const plan = PLANS[s.plan];
      const model = plan.models.includes(s.writerModel) ? s.writerModel : plan.models[0];
      const cost = CREDIT_COST[model];
      const apiKey = await secret('claude', 'Claude API key');
      const meta = await readMeta(dir);
      const picked = (meta.ideas ?? []).filter((i) => ideaIds.includes(i.id) && !i.script);
      if (picked.length === 0) throw new Error('ยังไม่ได้เลือกเรื่อง');
      const have = (await credits(s)).remaining;
      if (have < cost * picked.length) throw new Error(`เครดิตไม่พอ: ต้องใช้ ${cost * picked.length} เครดิต เหลือ ${have} เครดิต`);
      const spec = a.spec ? await readFile(a.spec, 'utf8') : null;
      const written: string[] = [];
      const failed: { title: string; reason: string }[] = [];
      const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
      for (const [k, idea] of picked.entries()) {
        if (signal.aborted) break;
        const ep = await scanEpisode(dir);
        emit('writer', { stage: 'write', item: idea.id, detail: `เรื่อง ${k + 1}/${picked.length} · ${idea.title}` });
        try {
          const res = await writeShorts({ apiKey, spec, character: a.character, episode: ep, index: await loadIndex(ep), model, ideas: [idea], signal });
          const sh = res.shorts[0];
          await mkdir(ep.out.script, { recursive: true });
          await writeFile(join(ep.out.script, `${sh.name}.txt`), sh.text, 'utf8');
          await spend(`${sh.name} · ${idea.title}`, cost, model);
          const m = await readMeta(dir);
          await writeMeta(dir, { ideas: (m.ideas ?? []).map((i) => (i.id === idea.id ? { ...i, script: sh.name } : i)) });
          written.push(sh.name);
          for (const key of Object.keys(usage) as (keyof typeof usage)[]) usage[key] += res.usage[key];
          emit('writer', { stage: 'written', item: idea.id });
        } catch (e) {
          if (signal.aborted) break;
          failed.push({ title: idea.title, reason: e instanceof Error ? e.message : String(e) });
        }
      }
      if (written.length === 0 && failed.length) throw new Error(failed.map((f) => `${f.title}: ${f.reason}`).join('\n'));
      return { written, failed, usage, spent: written.length * cost, model, episode: await episodeView(dir) };
    }),
  );

  ipcMain.handle('tts:voices', async (_e, provider: TtsProvider) => listVoices(provider, await ttsSecret(provider)));

  ipcMain.handle('tts:preview', async (_e, provider: TtsProvider, voice: string) => {
    const s = await loadSettings();
    if (provider === 'elevenlabs' && !PLANS[s.plan].elevenlabs) throw new Error('เสียง ElevenLabs ใช้ได้ในแพ็กเกจ Pro');
    const key = createHash('sha1').update(`${provider}|${voice}|${s.tts.googleRate}|${s.tts.elevenModel}`).digest('hex').slice(0, 12);
    const base = join(app.getPath('userData'), 'cache', 'preview', key);
    const hit = ['wav', 'mp3'].map((x) => `${base}.${x}`).find((f) => existsSync(f));
    if (hit) return hit;
    return previewVoice(
      { provider, apiKey: await ttsSecret(provider), voice, speakingRate: s.tts.googleRate, model: s.tts.elevenModel },
      'สวัสดีครับ นี่คือเสียงตัวอย่างสำหรับคลิปสั้นของช่องคุณ',
      base,
    );
  });

  ipcMain.handle('tts:run', async (_e, dir: string, names: string[]) =>
    runJob('tts', async (signal) => {
      const s = await loadSettings();
      const provider = s.tts.provider;
      if (provider === 'elevenlabs' && !PLANS[s.plan].elevenlabs) throw new Error('เสียง ElevenLabs ใช้ได้ในแพ็กเกจ Pro');
      const apiKey = await ttsSecret(provider);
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
      if (!a.background) throw new Error('ยังไม่ได้เลือกภาพพื้นหลังของช่องในหน้าตั้งค่า');
      // Basic ใช้เลย์เอาต์มาตรฐาน (แสดงครบ) · Pro เปิด-ปิดแต่ละส่วนได้
      const show: ShowOptions = PLANS[s.plan].renderToggles ? s.show : DEFAULTS.show;
      const fontDirs = a.channel.assetsDir ? [a.channel.assetsDir] : [];
      const font = resolveFont(s.subtitleFont || 'Sarabun', 'bold', fontDirs);
      const ep = await scanEpisode(dir);
      if (!ep.finalVideo) throw new Error('ไม่พบวิดีโอในโฟลเดอร์ตอน');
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
          show,
        });
        await writeFile(join(ep.out.video, `${sc.id}.blueprint.json`), JSON.stringify(built.blueprint, null, 2), 'utf8');
        emit('render', { stage: 'render', item: name, detail: `เรื่อง ${k + 1}/${names.length} · เรนเดอร์` });
        const rep = await renderBlueprint(built.blueprint, {
          source: ep.finalVideo,
          voice: sc.voice,
          background: a.background,
          logo: show.logo && a.logo ? a.logo : undefined,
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
