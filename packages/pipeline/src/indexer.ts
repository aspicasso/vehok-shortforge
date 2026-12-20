/**
 * ขั้นที่ 2 (ส่วนในเครื่อง): แยกเสียงบิตเรตต่ำ ตรวจจับการเปลี่ยนฉาก และดึงภาพนิ่ง 1 ภาพต่อช็อต
 * ผลลัพธ์คือ index.json + keyframes/*.jpg ที่ส่งขึ้น Vision AI ได้ (ภาพยาวด้านละไม่เกิน 512px)
 * ไฟล์วิดีโอต้นฉบับไม่ถูกอัปโหลดไปไหน
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { msToTimecode } from '@vehok/blueprint';
import { ffmpeg } from './proc.ts';
import { probe, type MediaInfo } from './probe.ts';

export interface IndexedShot {
  id: string;
  number: number;
  start_ms: number;
  end_ms: number;
  source_start: string;
  source_end: string;
  /** path ของภาพนิ่ง เทียบกับโฟลเดอร์ผลลัพธ์ */
  keyframe: string;
  /** ช่องให้ Vision AI เติมคำอธิบายภาพ */
  description: string | null;
  /** Short ที่ใช้ช็อตนี้ไปแล้ว (กันภาพซ้ำข้ามตอน) */
  used_in: string[];
}

export interface MediaIndex {
  version: 1;
  source: string;
  media: MediaInfo;
  audio: string | null;
  scene_threshold: number;
  shots: IndexedShot[];
}

export interface IndexOptions {
  outDir: string;
  /** 0..1 ยิ่งต่ำยิ่งตัดช็อตถี่ (PySceneDetect ContentDetector ≈ 0.3 ของ FFmpeg) */
  sceneThreshold?: number;
  /** ช็อตสั้นกว่านี้จะถูกรวมกับช็อตก่อนหน้า */
  minShotMs?: number;
  /** ช็อตยาวกว่านี้จะถูกซอยเป็นช่วง ๆ เพื่อให้มีภาพให้เลือกพอ */
  maxShotMs?: number;
  keyframeMaxSide?: number;
  onProgress?: (stage: string, detail?: string) => void;
}

export async function extractAudio(source: string, outFile: string): Promise<void> {
  // mono 16 kHz 48 kbps พอสำหรับ Whisper และเล็กพอจะส่งขึ้น API ได้
  await ffmpeg(['-y', '-i', source, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'libmp3lame', '-b:a', '48k', outFile]);
}

/** คืนเวลา (ms) ที่ภาพเปลี่ยนฉาก โดยใช้ตัวกรอง scene ของ FFmpeg บนภาพย่อขนาด */
export async function detectSceneCuts(source: string, threshold: number): Promise<number[]> {
  const res = await ffmpeg([
    '-i', source,
    '-an', '-sn',
    '-vf', `scale=320:-2,select='gt(scene\\,${threshold})',showinfo`,
    '-f', 'null', '-',
  ]);
  const cuts: number[] = [];
  for (const m of res.stderr.matchAll(/pts_time:([\d.]+)/g)) cuts.push(Math.round(Number(m[1]) * 1000));
  return cuts.sort((a, b) => a - b);
}

/** แปลงจุดตัดเป็นช่วงช็อต: รวมช่วงสั้นเกิน และซอยช่วงยาวเกิน */
export function cutsToShots(cuts: number[], durationMs: number, minShotMs: number, maxShotMs: number): [number, number][] {
  const bounds = [0, ...cuts.filter((c) => c > 0 && c < durationMs), durationMs];
  const merged: number[] = [0];
  for (const b of bounds.slice(1, -1)) {
    if (b - merged[merged.length - 1] >= minShotMs) merged.push(b);
  }
  if (durationMs - merged[merged.length - 1] < minShotMs && merged.length > 1) merged.pop();
  merged.push(durationMs);

  const spans: [number, number][] = [];
  for (let i = 0; i < merged.length - 1; i++) {
    const [a, b] = [merged[i], merged[i + 1]];
    const parts = Math.max(1, Math.ceil((b - a) / maxShotMs));
    const step = (b - a) / parts;
    for (let p = 0; p < parts; p++) spans.push([Math.round(a + p * step), Math.round(a + (p + 1) * step)]);
  }
  return spans;
}

export async function indexVideo(source: string, opts: IndexOptions): Promise<MediaIndex> {
  const threshold = opts.sceneThreshold ?? 0.3;
  const minShot = opts.minShotMs ?? 1200;
  const maxShot = opts.maxShotMs ?? 8000;
  const maxSide = opts.keyframeMaxSide ?? 512;
  const say = opts.onProgress ?? (() => {});

  await mkdir(join(opts.outDir, 'keyframes'), { recursive: true });
  const media = await probe(source);
  if (!media.hasVideo) throw new Error('ไฟล์นี้ไม่มีภาพวิดีโอ');

  let audio: string | null = null;
  if (media.hasAudio) {
    say('audio', 'แยกเสียง .mp3');
    audio = 'audio.mp3';
    await extractAudio(source, join(opts.outDir, audio));
  }

  say('scenes', 'ตรวจจับการเปลี่ยนฉาก');
  const cuts = await detectSceneCuts(source, threshold);
  const spans = cutsToShots(cuts, media.durationMs, minShot, maxShot);

  const shots: IndexedShot[] = [];
  for (const [i, [start, end]] of spans.entries()) {
    const number = i + 1;
    const id = `shot_${String(number).padStart(4, '0')}`;
    const keyframe = `keyframes/${id}.jpg`;
    // ภาพกลางช็อต: เลี่ยงเฟรมเฟดตรงรอยต่อ และไม่ seek ชิดท้ายไฟล์เกินไป (ได้ไฟล์ว่าง)
    const at = Math.min((start + end) / 2, media.durationMs - 400) / 1000;
    say('keyframes', `${number}/${spans.length}`);
    await ffmpeg([
      '-y', '-ss', at.toFixed(3), '-i', source,
      '-frames:v', '1',
      '-vf', `scale='if(gt(iw,ih),min(${maxSide},iw),-2)':'if(gt(iw,ih),-2,min(${maxSide},ih))'`,
      '-q:v', '4',
      join(opts.outDir, keyframe),
    ]);
    shots.push({
      id,
      number,
      start_ms: start,
      end_ms: end,
      source_start: msToTimecode(start),
      source_end: msToTimecode(end),
      keyframe,
      description: null,
      used_in: [],
    });
  }

  const index: MediaIndex = { version: 1, source, media, audio, scene_threshold: threshold, shots };
  await writeFile(join(opts.outDir, 'index.json'), JSON.stringify(index, null, 2), 'utf8');
  return index;
}
