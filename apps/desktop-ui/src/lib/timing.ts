/**
 * เวลาแบบรายคำ "ตัวอย่าง" — ในแอปจริงจะได้จาก TTS (Mode B) หรือ Whisper (Mode A)
 * ที่นี่ประมาณจากจำนวนตัวอักษรเพื่อให้พรีวิวคาราโอเกะและ Blueprint มีข้อมูลครบ
 */
import { segmentThaiWords, visibleLength } from './thai';

const MS_PER_CHAR = 85;
const MIN_WORD_MS = 140;
const PHRASE_PAUSE_MS = 220;
const PARAGRAPH_PAUSE_MS = 350;
/** ซับต้องอยู่บรรทัดเดียว: จำกัดความยาวต่อบรรทัด */
const LINE_MAX_CHARS = 24;
const LINE_SOFT_CHARS = 12;

export interface TimedWord {
  text: string;
  start_ms: number;
  end_ms: number;
}
export interface TimedLine {
  start_ms: number;
  end_ms: number;
  words: TimedWord[];
}
export interface TimedParagraph {
  index: number;
  start_ms: number;
  end_ms: number;
  lines: TimedLine[];
}

export function timeParagraphs(texts: string[]): { paragraphs: TimedParagraph[]; voiceMs: number } {
  const paragraphs: TimedParagraph[] = [];
  let t = 0;
  let lastWordEnd = 0;

  texts.forEach((raw, index) => {
    const text = raw.replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (paragraphs.length > 0) t += PARAGRAPH_PAUSE_MS;

    const start = t;
    const lines: TimedLine[] = [];
    let current: TimedWord[] = [];
    let currentChars = 0;
    const closeLine = () => {
      if (current.length === 0) return;
      const last = current[current.length - 1];
      last.text = last.text.trimEnd();
      lines.push({ start_ms: current[0].start_ms, end_ms: last.end_ms, words: current });
      current = [];
      currentChars = 0;
    };

    for (const token of segmentThaiWords(text)) {
      const chars = visibleLength(token);
      if (chars === 0) continue;
      if (currentChars + chars > LINE_MAX_CHARS) closeLine();
      const dur = Math.max(MIN_WORD_MS, chars * MS_PER_CHAR);
      current.push({ text: token, start_ms: t, end_ms: t + dur });
      currentChars += chars;
      t += dur;
      lastWordEnd = t;
      if (/\s$/.test(token)) {
        t += PHRASE_PAUSE_MS;
        if (currentChars >= LINE_SOFT_CHARS) closeLine();
      }
    }
    closeLine();
    t = lastWordEnd;
    if (lines.length > 0) paragraphs.push({ index, start_ms: start, end_ms: t, lines });
  });

  // ให้แต่ละย่อหน้ายาวไปจนชนย่อหน้าถัดไป (ภาพไม่ขาดช่วงระหว่างหยุดหายใจ)
  paragraphs.forEach((p, i) => {
    if (i < paragraphs.length - 1) p.end_ms = paragraphs[i + 1].start_ms;
  });
  return { paragraphs, voiceMs: lastWordEnd };
}

export function estimateVoiceMs(texts: string[]): number {
  return timeParagraphs(texts).voiceMs;
}
