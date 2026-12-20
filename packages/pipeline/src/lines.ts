/**
 * แบ่งคำเป็นบรรทัดซับ "บรรทัดเดียว" ตามความกว้างจริงของฟอนต์
 * กติกา: ห้ามลดขนาดฟอนต์เพื่อยัดคำ ถ้ายาวเกินให้ขึ้นท่อนใหม่ที่ขอบคำ
 */
import type { SubtitleLine, WordTiming } from '@vehok/blueprint';
import { visibleLength } from './thai.ts';

export type Measure = (text: string) => number;

export interface ChunkOptions {
  maxWidth: number;
  /** ถ้าบรรทัดยาวถึงจำนวนตัวอักษรนี้แล้วเจอช่องว่าง ให้ตัดบรรทัดตรงนั้น (ท่อนละราว 8–12 ตัว) */
  softChars?: number;
}

/**
 * คำละตินที่กว้างเกินบรรทัดเดียว (AndroidHeadlines) แยกที่ตัวพิมพ์ใหญ่ แบ่งเวลาตามจำนวนตัวอักษร
 * คำที่แยกไม่ได้ปล่อยไว้ตามเดิม (ตัวสร้าง .ass จะเตือน)
 */
function splitWideWords(words: WordTiming[], measure: Measure, maxWidth: number): WordTiming[] {
  return words.flatMap((w) => {
    if (measure(w.text.trim()) <= maxWidth) return [w];
    const parts = w.text.split(/(?<=[a-z0-9])(?=[A-Z])/);
    if (parts.length < 2) return [w];
    const total = parts.reduce((a, p) => a + p.length, 0);
    let acc = 0;
    return parts.map((text, i) => {
      const start_ms = Math.round(w.start_ms + ((w.end_ms - w.start_ms) * acc) / total);
      acc += text.length;
      const end_ms = i === parts.length - 1 ? w.end_ms : Math.round(w.start_ms + ((w.end_ms - w.start_ms) * acc) / total);
      return { text, start_ms, end_ms };
    });
  });
}

export function chunkWords(input: WordTiming[], measure: Measure, opts: ChunkOptions): SubtitleLine[] {
  const soft = opts.softChars ?? 9;
  const words = splitWideWords(input, measure, opts.maxWidth);
  const lines: SubtitleLine[] = [];
  let cur: WordTiming[] = [];

  const text = (ws: WordTiming[]) => ws.map((w) => w.text).join('').trim();
  const close = () => {
    if (cur.length === 0) return;
    lines.push({ start_ms: cur[0].start_ms, end_ms: cur[cur.length - 1].end_ms, words: cur });
    cur = [];
  };

  for (const w of words) {
    if (cur.length > 0 && measure(text([...cur, w])) > opts.maxWidth) close();
    cur.push(w);
    if (/\s$/.test(w.text) && visibleLength(text(cur)) >= soft) close();
  }
  close();

  // ตัดช่องว่างท้ายบรรทัดออกจากคำสุดท้าย (ไม่ให้ไปดันตำแหน่งกึ่งกลาง)
  for (const l of lines) {
    const last = l.words[l.words.length - 1];
    l.words[l.words.length - 1] = { ...last, text: last.text.trimEnd() || last.text };
  }
  return lines;
}

/** บรรทัดจาก Blueprint ที่กว้างเกินจะถูกแบ่งใหม่ ส่วนบรรทัดที่พอดีอยู่ตามเดิม */
export function refitLines(lines: SubtitleLine[], measure: Measure, opts: ChunkOptions): { lines: SubtitleLine[]; split: number } {
  const out: SubtitleLine[] = [];
  let split = 0;
  for (const line of lines) {
    const full = line.words.map((w) => w.text).join('').trim();
    if (measure(full) <= opts.maxWidth) {
      out.push(line);
      continue;
    }
    split++;
    out.push(...chunkWords(line.words, measure, opts));
  }
  return { lines: out, split };
}
