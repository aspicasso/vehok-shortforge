/**
 * จับจังหวะเสียงพากย์จริง → เวลาย่อหน้าและเวลารายคำ (วิธีเดียวกับห้อง Short Editor)
 * 1) silencedetect หาจุดหายใจ แล้วเลือกจุดที่ใกล้ตำแหน่งที่คาดของรอยต่อย่อหน้าที่สุด
 * 2) ในแต่ละย่อหน้า แบ่งเวลาให้คำตามสัดส่วนจำนวนตัวอักษรที่มองเห็น
 * ถ้ามี word timestamps จาก TTS/Whisper ภายหลัง ให้ใช้แทนขั้นที่ 2 ได้เลย
 */
import { msToTimecode, timecodeToMs, type Blueprint, type SubtitleLine, type WordTiming } from '@vehok/blueprint';
import { chunkWords, type Measure } from './lines.ts';
import { ffmpeg } from './proc.ts';
import { probe } from './probe.ts';
import { segmentThaiWords, visibleLength } from './thai.ts';

export interface Silence {
  start_ms: number;
  end_ms: number;
}

export async function detectSilences(file: string, noiseDb = -35, minSec = 0.3): Promise<Silence[]> {
  const res = await ffmpeg(['-i', file, '-af', `silencedetect=noise=${noiseDb}dB:d=${minSec}`, '-f', 'null', '-']);
  const out: Silence[] = [];
  let start: number | null = null;
  for (const line of res.stderr.split(/\r?\n/)) {
    const s = /silence_start: ([\d.]+)/.exec(line);
    if (s) start = Math.round(Number(s[1]) * 1000);
    const e = /silence_end: ([\d.]+)/.exec(line);
    if (e && start !== null) {
      out.push({ start_ms: start, end_ms: Math.round(Number(e[1]) * 1000) });
      start = null;
    }
  }
  return out;
}

export interface AlignedParagraph {
  start_ms: number;
  end_ms: number;
  /** ช่วงที่มีเสียงพูดจริง (ไม่รวมช่วงเงียบหัว/ท้าย) */
  speech_start_ms: number;
  speech_end_ms: number;
  lines: SubtitleLine[];
}

export interface AlignResult {
  voiceMs: number;
  paragraphs: AlignedParagraph[];
  /** true ถ้าหาจุดหายใจได้ครบทุกรอยต่อ */
  matched: boolean;
}

/** แบ่งเวลา [a,b) ให้คำตามสัดส่วนตัวอักษรที่มองเห็น */
export function spreadWords(text: string, a: number, b: number): WordTiming[] {
  const tokens = segmentThaiWords(text.replace(/\s+/g, ' ').trim()).filter((t) => visibleLength(t) > 0);
  const weights = tokens.map((t) => visibleLength(t));
  const sum = weights.reduce((x, y) => x + y, 0) || 1;
  const words: WordTiming[] = [];
  let acc = 0;
  tokens.forEach((t, i) => {
    const s = Math.round(a + ((b - a) * acc) / sum);
    acc += weights[i];
    const e = Math.max(s + 1, Math.round(a + ((b - a) * acc) / sum));
    words.push({ text: t, start_ms: s, end_ms: e });
  });
  return words;
}

export function alignToSilences(texts: string[], voiceMs: number, silences: Silence[], measure: Measure, maxWidth: number): AlignResult {
  const lead = silences.find((s) => s.start_ms <= 10);
  const tail = silences.find((s) => s.end_ms >= voiceMs - 10);
  const speechStart = lead ? lead.end_ms : 0;
  const speechEnd = tail ? tail.start_ms : voiceMs;
  const inner = silences.filter((s) => s !== lead && s !== tail);

  // ตำแหน่งที่คาดของรอยต่อ ตามสัดส่วนความยาวข้อความ
  const lens = texts.map((t) => Math.max(1, visibleLength(t)));
  const total = lens.reduce((a, b) => a + b, 0);
  const expected: number[] = [];
  let acc = 0;
  for (let i = 0; i < texts.length - 1; i++) {
    acc += lens[i];
    expected.push(speechStart + ((speechEnd - speechStart) * acc) / total);
  }

  // เลือกจุดเงียบตามลำดับ: ใกล้ตำแหน่งที่คาดที่สุด และต้องอยู่หลังจุดที่เลือกก่อนหน้า
  const picked: Silence[] = [];
  let matched = inner.length >= expected.length;
  let from = 0;
  for (const exp of expected) {
    let best = -1;
    let bestDist = Infinity;
    for (let j = from; j < inner.length - (expected.length - picked.length - 1); j++) {
      const mid = (inner[j].start_ms + inner[j].end_ms) / 2;
      const dist = Math.abs(mid - exp) - (inner[j].end_ms - inner[j].start_ms) * 0.5;
      if (dist < bestDist) {
        bestDist = dist;
        best = j;
      }
    }
    if (best < 0) {
      matched = false;
      picked.push({ start_ms: Math.round(exp), end_ms: Math.round(exp) });
    } else {
      picked.push(inner[best]);
      from = best + 1;
    }
  }

  const paragraphs: AlignedParagraph[] = texts.map((text, i) => {
    const sStart = i === 0 ? speechStart : picked[i - 1].end_ms;
    const sEnd = i === texts.length - 1 ? speechEnd : picked[i].start_ms;
    const words = spreadWords(text, sStart, Math.max(sStart + 100, sEnd));
    return {
      // ช่วงภาพของย่อหน้าต่อกันเต็ม: ตัดภาพตรงกลางระหว่างช่วงพูด
      start_ms: i === 0 ? 0 : Math.round((picked[i - 1].start_ms + picked[i - 1].end_ms) / 2),
      end_ms: i === texts.length - 1 ? voiceMs : Math.round((picked[i].start_ms + picked[i].end_ms) / 2),
      speech_start_ms: sStart,
      speech_end_ms: sEnd,
      lines: chunkWords(words, measure, { maxWidth }),
    };
  });
  return { voiceMs, paragraphs, matched };
}

export async function alignVoice(voiceFile: string, texts: string[], measure: Measure, maxWidth: number): Promise<AlignResult> {
  const info = await probe(voiceFile);
  // ปรับเกณฑ์ความเงียบทีละนิดจนได้จุดหายใจพอกับจำนวนรอยต่อ
  let best: AlignResult | null = null;
  for (const [db, d] of [[-35, 0.3], [-32, 0.25], [-30, 0.2], [-38, 0.35], [-28, 0.15]] as const) {
    const sil = await detectSilences(voiceFile, db, d);
    const r = alignToSilences(texts, info.durationMs, sil, measure, maxWidth);
    best ??= r;
    if (r.matched) return r;
  }
  return best!;
}

/**
 * ใส่เวลาจริงจากเสียงพากย์กลับลง Blueprint: ช็อตในแต่ละย่อหน้ายืด/หดตามสัดส่วนเดิม
 * การ์ดข้อมูลเลื่อนตามย่อหน้าที่มันอยู่ และความยาวคลิปคำนวณใหม่
 */
export function retimeBlueprint(bp: Blueprint, aligned: AlignResult): Blueprint {
  if (aligned.paragraphs.length !== bp.timeline.length) {
    throw new Error(`จำนวนย่อหน้าไม่ตรง: เสียง ${aligned.paragraphs.length} / Blueprint ${bp.timeline.length}`);
  }
  const mapTime = (t: number): number => {
    const i = bp.timeline.findIndex((s) => t >= s.start_ms && t <= s.end_ms);
    if (i < 0) return Math.min(t, aligned.voiceMs);
    const seg = bp.timeline[i];
    const p = aligned.paragraphs[i];
    const f = (t - seg.start_ms) / Math.max(1, seg.end_ms - seg.start_ms);
    return Math.round(p.start_ms + f * (p.end_ms - p.start_ms));
  };

  const timeline = bp.timeline.map((seg, i) => {
    const p = aligned.paragraphs[i];
    const shots = seg.shots.map((s, j) => {
      const out_start_ms = j === 0 ? p.start_ms : mapTime(s.out_start_ms);
      const out_end_ms = j === seg.shots.length - 1 ? p.end_ms : mapTime(s.out_end_ms);
      // ภาพเล่นความเร็วจริง: ช่วงในต้นฉบับยืด/หดตามเวลาบนจอใหม่ (ตัวเรนเดอร์ค้างเฟรมถ้าต้นฉบับหมดก่อน)
      const srcStart = timecodeToMs(s.source_start);
      return { ...s, out_start_ms, out_end_ms, source_end: msToTimecode(srcStart + (out_end_ms - out_start_ms)) };
    });
    return { ...seg, start_ms: p.start_ms, end_ms: p.end_ms, shots, subtitle_lines: p.lines };
  });

  const info_cards = bp.info_cards.map((c) => ({ ...c, start_ms: mapTime(c.start_ms), end_ms: Math.min(aligned.voiceMs, mapTime(c.end_ms)) }));
  return {
    ...bp,
    audio: { ...bp.audio, voice_duration_ms: aligned.voiceMs },
    duration_ms: aligned.voiceMs + bp.end_hold.duration_ms,
    timeline,
    info_cards,
  };
}
