/**
 * อ่าน "บล็อกส่งต่อ" ของห้อง Shorts Script Writer (HCBR V.1.3 หัวข้อ 8.2)
 * ไฟล์ Short\script\PS###-S#_ประเภท.txt ตั้งแต่ === PS###-S# === ถึง === END ===
 * ห้องตัดต่ออ่านตามชื่อหัวข้อ จึงอ่านตามชื่อหัวข้อเหมือนกัน
 */

export interface SourceRange {
  start_ms: number;
  end_ms: number;
  /** หมายเลขช็อตที่บทอ้าง เช่น "#67–71" (ของ index ห้องตัดต่อ ใช้อ้างอิงเท่านั้น) */
  shot_ref: string | null;
}

export interface VisualCue {
  paragraph: number;
  ranges: SourceRange[];
  /** HOOK / CONTEXT / BUT / REVEAL */
  label: string | null;
  note: string;
  /** "ใส่เครดิต X" หรือ "เครดิต X" → X */
  credit: string | null;
}

export interface Handoff {
  id: string;
  type: string;
  voiceFile: string | null;
  onScreenText: string | null;
  coverCard: string | null;
  coverTitle: string | null;
  coverSubtitle: string | null;
  /** บทพากย์ (ตัวเลขเป็นคำอ่าน) ย่อหน้าละหนึ่งช่วงหายใจ */
  voice: string[];
  /** ซับ (ตัวเลขอารบิก) ย่อหน้าเท่ากับบทพากย์ */
  subtitles: string[];
  visuals: VisualCue[];
  closingQuestion: string | null;
  warnings: string[];
}

/** 3:21.87 · 0:29 · 1:03:21.5 → มิลลิวินาที */
export function parseClock(text: string): number {
  const parts = text.trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) throw new Error(`เวลาไม่ถูกต้อง: ${text}`);
  return Math.round(parts.reduce((acc, n) => acc * 60 + n, 0) * 1000);
}

const RANGE = /(#[\d–\-,]+\s+)?(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?)\s*[–\-]\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?)/g;

function field(text: string, name: string): string | null {
  const m = new RegExp(`^${name}:[ \\t]*(.*)$`, 'm').exec(text);
  return m && m[1].trim() ? m[1].trim() : null;
}

function section(text: string, name: string): string {
  const m = new RegExp(`^\\[${name}\\][ \\t]*\\r?\\n([\\s\\S]*?)(?=^\\[[^\\]]+\\][ \\t]*$|^คำถามปิดบนจอ:|^=== END ===)`, 'm').exec(text);
  return m ? m[1] : '';
}

const paragraphs = (block: string) =>
  block
    .split(/\r?\n[ \t]*\r?\n/)
    .map((p) => p.replace(/\s*\r?\n\s*/g, ' ').trim())
    .filter(Boolean);

export function parseHandoff(text: string): Handoff {
  const warnings: string[] = [];
  const id = /^===\s*(\S+)\s*===/m.exec(text)?.[1];
  if (!id) throw new Error('ไม่พบหัวบล็อก === PS###-S# ===');

  const voice = paragraphs(section(text, 'บทพากย์'));
  const subtitles = paragraphs(section(text, 'ซับ'));
  if (voice.length === 0) throw new Error('ไม่พบ [บทพากย์]');
  if (subtitles.length !== voice.length) {
    warnings.push(`[ซับ] มี ${subtitles.length} ย่อหน้า แต่ [บทพากย์] มี ${voice.length} ย่อหน้า`);
  }

  const visuals: VisualCue[] = [];
  for (const line of section(text, 'ภาพ').split(/\r?\n/)) {
    const m = /^ย่อหน้า\s*(\d+)\s*:\s*(.+)$/.exec(line.trim());
    if (!m) continue;
    const body = m[2];
    const ranges: SourceRange[] = [];
    for (const r of body.matchAll(RANGE)) {
      const start_ms = parseClock(r[2]);
      const end_ms = parseClock(r[3]);
      if (end_ms > start_ms) ranges.push({ start_ms, end_ms, shot_ref: r[1]?.trim() ?? null });
    }
    const label = /·\s*(HOOK|CONTEXT|BUT|REVEAL)\s*$/.exec(body)?.[1] ?? null;
    const credit = /(?:ใส่)?เครดิต\s+([^)\s·,]+(?:\s[^)\s·,]+)?)/.exec(body)?.[1]?.trim() ?? null;
    if (ranges.length === 0) warnings.push(`ย่อหน้า ${m[1]} ไม่มี timecode ในช่อง [ภาพ]`);
    visuals.push({ paragraph: Number(m[1]), ranges, label, note: body, credit });
  }
  if (visuals.length !== voice.length) warnings.push(`[ภาพ] มี ${visuals.length} บรรทัด แต่บทมี ${voice.length} ย่อหน้า`);

  return {
    id,
    type: field(text, 'ประเภท') ?? '',
    voiceFile: field(text, 'ไฟล์เสียง'),
    onScreenText: field(text, 'คำบนจอ'),
    coverCard: field(text, 'ปก-การ์ด'),
    coverTitle: field(text, 'ปก-หัวเรื่อง'),
    coverSubtitle: field(text, 'ปก-บรรทัดรอง'),
    voice,
    subtitles,
    visuals,
    closingQuestion: field(text, 'คำถามปิดบนจอ'),
    warnings,
  };
}
