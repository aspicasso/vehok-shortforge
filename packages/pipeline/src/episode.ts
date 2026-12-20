/**
 * ขั้นที่ 1: อ่านโฟลเดอร์ตอน (เช่น "PS035 ไอโฟน18") แล้วหาไฟล์ที่ห้องอื่นใช้
 *
 * โครงโฟลเดอร์ตาม Plainsight:
 *   PS### ชื่อ\PS### ชื่อ.mp4            ← คลิปไฟนอล
 *   PS### ชื่อ\Long\Writer-…md Editor-…md Voiceover-…md *.srt
 *   PS### ชื่อ\Short\script\PS###-S#_ประเภท.txt (.wav)   ← บท Short ของห้อง 3 (อ่านอย่างเดียว)
 *   PS### ชื่อ\ShortForge\…                 ← ของที่โปรแกรมนี้สร้าง (ไม่เขียนทับไฟล์ของห้องอื่น)
 */
import { existsSync, readdirSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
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

export interface Episode {
  dir: string;
  /** PS035 */
  code: string;
  title: string;
  finalVideo: string | null;
  long: { writer: string | null; editor: string | null; voiceover: string | null; srt: string | null };
  /** ข้อความการ์ดหัวข้อ: คำแรกใน ## Tags ของไฟล์ Writer */
  topic: string | null;
  scripts: ShortScript[];
  /** โฟลเดอร์ที่โปรแกรมนี้เขียน */
  out: { root: string; script: string; voice: string; video: string };
  /** เลข S ถัดไปที่ว่าง (นับทั้งของห้อง 3 และของโปรแกรมนี้) */
  nextS: number;
  missing: string[];
}

const ls = (dir: string) => (existsSync(dir) ? readdirSync(dir) : []);
const pick = (dir: string, re: RegExp) => {
  const f = ls(dir).find((n) => re.test(n));
  return f ? join(dir, f) : null;
};

/** "## Tags" → บรรทัดแรกที่มีข้อความ → คำก่อนจุลภาคแรก */
export function topicFromWriter(md: string): string | null {
  const m = /^##\s*Tags\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/m.exec(md);
  if (!m) return null;
  const line = m[1].split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith('```'));
  return line?.split(/[,،]/)[0].trim() || null;
}

export async function scanEpisode(dir: string): Promise<Episode> {
  const name = basename(dir);
  const code = /PS\d{3,4}/i.exec(name)?.[0].toUpperCase() ?? name.split(/\s/)[0];
  const missing: string[] = [];

  const videos = ls(dir)
    .filter((n) => /\.(mp4|mov|mkv)$/i.test(n))
    .map((n) => join(dir, n))
    .sort((a, b) => statSync(b).size - statSync(a).size);
  const finalVideo = videos[0] ?? null;
  if (!finalVideo) missing.push('คลิปไฟนอล (.mp4 ที่รากของโฟลเดอร์ตอน)');

  const longDir = join(dir, 'Long');
  const long = {
    writer: pick(longDir, /^Writer-.*\.md$/i),
    editor: pick(longDir, /^Editor-.*\.md$/i),
    voiceover: pick(longDir, /^Voiceover-.*\.md$/i),
    srt: pick(longDir, /\.srt$/i),
  };
  if (!long.writer && !long.editor && !long.voiceover) missing.push('บทของตอน (Long\\Writer / Editor / Voiceover .md)');

  let topic: string | null = null;
  if (long.writer) topic = topicFromWriter(await readFile(long.writer, 'utf8'));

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
      const m = /^(PS\d+-S(\d+))_?(.*)\.txt$/i.exec(f);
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

  return { dir, code, title: name, finalVideo, long, topic, scripts, out, nextS: maxS + 1, missing };
}
