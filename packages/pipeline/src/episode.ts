/**
 * ขั้นที่ 1: อ่านโฟลเดอร์ตอน แล้วนับสิ่งที่ใช้ได้: วิดีโอ ข้อความ (.txt .md) และซับ (.srt)
 *
 * ไม่บังคับชื่อไฟล์หรือโครงโฟลเดอร์: เจอไฟล์ข้อความอะไรก็ใช้เป็นข้อมูลแต่งบท (transcript, voiceover, editor, writer)
 * วิดีโอที่ใหญ่ที่สุดคือคลิปไฟนอล
 *   <ตอน>\Short\script\*-S#_ประเภท.txt   ← บท Short ของห้องเขียนบทเดิม (อ่านอย่างเดียว)
 *   <ตอน>\ShortForge\…                      ← ของที่โปรแกรมนี้สร้าง (ไม่เขียนทับไฟล์อื่น)
 */
import { existsSync, readdirSync, statSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseHandoff, type Handoff } from './handoff.ts';

export interface ShortScript {
  /** PS035-S1 */
  id: string;
  /** ชื่อไฟล์ไม่มีนามสกุล เช่น PS035-S1_สาระ */
  name: string;
  type: string;
  file: string;
  /** shortforge = โปรแกรมนี้แต่ง · room3 = ห้องเขียนบทเดิม */
  origin: 'shortforge' | 'room3';
  /** ไฟล์เสียงที่พบ (ไม่มี = ยังต้องเจนเสียง) */
  voice: string | null;
  /** คลิปที่ตัดแล้วใน ShortForge\video */
  video: string | null;
  handoff: Handoff;
  /** จำนวนตัวอักษรบทพากย์ (ไม่นับช่องว่าง) */
  voiceChars: number;
}

export interface SourceText {
  file: string;
  /** เดาจากชื่อไฟล์ ใช้ติดป้ายให้ AI เท่านั้น */
  role: 'writer' | 'editor' | 'voiceover' | 'transcript' | 'text';
  chars: number;
}

/** เรื่องแบบย่อจากขั้นหาเรื่อง (ยังไม่หักเครดิต) */
export interface Idea {
  id: string;
  title: string;
  type: string;
  summary: string;
  /** ชื่อไฟล์บทเต็มเมื่อแต่งแล้ว เช่น PS036-S1_สาระ */
  script: string | null;
}

interface EpisodeMeta {
  topic?: string;
  topicSource?: 'user' | 'ai';
  ideas?: Idea[];
}

const metaFile = (dir: string) => join(dir, 'ShortForge', 'episode.json');

export async function readMeta(dir: string): Promise<EpisodeMeta> {
  try {
    return JSON.parse(await readFile(metaFile(dir), 'utf8')) as EpisodeMeta;
  } catch {
    return {};
  }
}

export async function writeMeta(dir: string, patch: EpisodeMeta): Promise<void> {
  const next = { ...(await readMeta(dir)), ...patch };
  await mkdir(join(dir, 'ShortForge'), { recursive: true });
  await writeFile(metaFile(dir), JSON.stringify(next, null, 2), 'utf8');
}

const MAX_TEXT_BYTES = 600_000;
const SKIP_DIRS = /^(ShortForge|Short|node_modules|\..*)$/i;
/** ไฟล์กฎห้องเขียนบทไม่ใช่ข้อมูลของตอน */
const NOT_SOURCE = /Script Writer|README/i;

function roleOf(name: string): SourceText['role'] {
  if (/writer/i.test(name)) return 'writer';
  if (/editor|cue/i.test(name)) return 'editor';
  if (/voice ?over|พากย์/i.test(name)) return 'voiceover';
  if (/transcript|ถอดเสียง|ซับ/i.test(name)) return 'transcript';
  return 'text';
}

export interface Episode {
  dir: string;
  /** PS035 */
  code: string;
  title: string;
  finalVideo: string | null;
  /** ไฟล์ที่พบในโฟลเดอร์ตอน (ราก + โฟลเดอร์ย่อยชั้นเดียว) ใช้ทุกไฟล์ที่เจอเป็นข้อมูลแต่งบท */
  sources: { videos: string[]; texts: SourceText[]; subs: string[] };
  /** ข้อความการ์ดหัวข้อ: ที่ผู้ใช้กรอก → ที่ AI เสนอตอนหาเรื่อง → คำแรกใน ## Tags ของไฟล์ Writer */
  topic: string | null;
  topicSource: 'user' | 'ai' | 'tags' | null;
  ideas: Idea[];
  scripts: ShortScript[];
  /** โฟลเดอร์ที่โปรแกรมนี้เขียน */
  out: { root: string; script: string; voice: string; video: string };
  /** เลข S ถัดไปที่ว่าง (นับทั้งของห้อง 3 และของโปรแกรมนี้) */
  nextS: number;
  missing: string[];
}

const ls = (dir: string) => (existsSync(dir) ? readdirSync(dir) : []);

/** "## Tags" → บรรทัดแรกที่มีข้อความ → คำก่อนจุลภาคแรก */
export function topicFromWriter(md: string): string | null {
  const m = /^##\s*Tags\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/m.exec(md);
  if (!m) return null;
  const line = m[1].split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith('```'));
  return line?.split(/[,،]/)[0].trim() || null;
}

export async function scanEpisode(dir: string): Promise<Episode> {
  const name = basename(dir);
  const code = (/PS-?\d{3,6}/i.exec(name)?.[0] ?? name.split(/\s/)[0]).replace(/[^\w-]/g, '').toUpperCase() || 'EP';
  const missing: string[] = [];

  const folders = [dir, ...ls(dir).filter((n) => !SKIP_DIRS.test(n) && statSync(join(dir, n)).isDirectory()).map((n) => join(dir, n))];
  const files = folders.flatMap((f) => ls(f).map((n) => join(f, n)).filter((p) => statSync(p).isFile()));
  const bySize = (a: string, b: string) => statSync(b).size - statSync(a).size;
  const videos = files.filter((p) => /\.(mp4|mov|mkv|webm)$/i.test(p)).sort(bySize);
  const subs = files.filter((p) => /\.(srt|vtt)$/i.test(p));
  const texts: SourceText[] = files
    .filter((p) => /\.(md|txt)$/i.test(p) && !NOT_SOURCE.test(basename(p)) && statSync(p).size > 0 && statSync(p).size <= MAX_TEXT_BYTES)
    .map((p) => ({ file: p, role: roleOf(basename(p)), chars: statSync(p).size }));
  const finalVideo = videos[0] ?? null;
  if (!finalVideo) missing.push('วิดีโอ (.mp4) ในโฟลเดอร์ตอน');
  if (texts.length === 0 && subs.length === 0) missing.push('ข้อความของตอน (.txt .md หรือ .srt) อย่างน้อยหนึ่งไฟล์');

  const meta = await readMeta(dir);
  let topic: string | null = meta.topic?.trim() || null;
  let topicSource: Episode['topicSource'] = topic ? (meta.topicSource ?? 'user') : null;
  if (!topic) {
    const writer = texts.find((t) => t.role === 'writer');
    if (writer) topic = topicFromWriter(await readFile(writer.file, 'utf8'));
    if (topic) topicSource = 'tags';
  }

  const root = join(dir, 'ShortForge');
  const out = {
    root,
    script: join(root, 'script'),
    voice: join(root, 'voice'),
    video: join(root, 'video'),
  };

  const room3 = join(dir, 'Short', 'script');
  const scripts: ShortScript[] = [];
  let maxS = 0;
  for (const [folder, origin] of [[out.script, 'shortforge'], [room3, 'room3']] as const) {
    for (const f of ls(folder).filter((n) => /\.txt$/i.test(n))) {
      const m = /^(.+-S(\d+))(?:_(.*))?\.txt$/i.exec(f);
      if (!m) continue;
      maxS = Math.max(maxS, Number(m[2]));
      const file = join(folder, f);
      const text = await readFile(file, 'utf8');
      if (!text.includes('[บทพากย์]')) continue;
      const handoff = parseHandoff(text);
      const nameNoExt = f.replace(/\.txt$/i, '');
      const voice =
        [join(out.voice, `${nameNoExt}.wav`), join(folder, `${nameNoExt}.wav`)].find((p) => existsSync(p)) ?? null;
      const videoFile = join(out.video, `${m[1]}.mp4`);
      scripts.push({
        id: m[1],
        name: nameNoExt,
        type: handoff.type ?? m[3] ?? '',
        file,
        origin,
        voice,
        video: existsSync(videoFile) ? videoFile : null,
        handoff,
        voiceChars: handoff.voice.join('').replace(/\s/g, '').length,
      });
    }
  }
  scripts.sort((a, b) => Number(a.id.split('-S')[1]) - Number(b.id.split('-S')[1]));

  return { dir, code, title: name, finalVideo, sources: { videos, texts, subs }, topic, topicSource, ideas: meta.ideas ?? [], scripts, out, nextS: maxS + 1, missing };
}
