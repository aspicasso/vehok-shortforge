/**
 * หาไฟล์ฟอนต์จากชื่อ family และวัดความกว้างข้อความจริงจากตารางฟอนต์
 * (ใช้ตัดบรรทัดซับให้ไม่เกิน 800px โดยไม่ลดขนาดฟอนต์)
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import opentype from 'opentype.js';

export type Weight = 'regular' | 'bold';

export interface ResolvedFont {
  /** ชื่อ family ที่ libass ต้องใช้ใน .ass (อ่านจากไฟล์ฟอนต์) */
  family: string;
  file: string;
  weight: Weight;
  /** true ถ้าใช้ฟอนต์สำรองแทนชื่อที่ขอ */
  fallback: boolean;
}

/** ฟอนต์สำรองตามลำดับ: ต้องมีอักษรไทยครบ */
const FALLBACK_FAMILIES = ['Noto Sans Thai', 'Leelawadee UI', 'Tahoma'];

function fontDirs(extra: string[]): string[] {
  const dirs = [...extra];
  if (process.platform === 'win32') {
    dirs.push(join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts'));
    if (process.env.LOCALAPPDATA) dirs.push(join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts'));
  } else if (process.platform === 'darwin') {
    dirs.push('/Library/Fonts', '/System/Library/Fonts', join(homedir(), 'Library', 'Fonts'));
  } else {
    dirs.push('/usr/share/fonts', '/usr/local/share/fonts', join(homedir(), '.fonts'), join(homedir(), '.local/share/fonts'));
  }
  return dirs.filter((d) => existsSync(d));
}

interface FontEntry {
  file: string;
  family: string;
  subfamily: string;
  weightClass: number;
}

const catalogCache = new Map<string, FontEntry[]>();

function listFontFiles(dir: string, depth = 0): string[] {
  const out: string[] = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory() && depth < 3) out.push(...listFontFiles(p, depth + 1));
    else if (/\.(ttf|otf)$/i.test(ent.name)) out.push(p);
  }
  return out;
}

function catalog(extraDirs: string[]): FontEntry[] {
  const key = extraDirs.join('|');
  const hit = catalogCache.get(key);
  if (hit) return hit;
  const entries: FontEntry[] = [];
  for (const dir of fontDirs(extraDirs)) {
    for (const file of listFontFiles(dir)) {
      try {
        const font = opentype.parse(toArrayBuffer(readFileSync(file)));
        const names = font.names as unknown as Record<string, Record<string, string> | undefined>;
        const pick = (n: Record<string, string> | undefined) => n?.en ?? Object.values(n ?? {})[0] ?? '';
        // typographic family (16) ก่อน เพราะ libass จับคู่กับชื่อนี้ได้ดีกว่า legacy family (1)
        const family = pick(names.preferredFamily) || pick(names.fontFamily);
        const subfamily = pick(names.preferredSubfamily) || pick(names.fontSubfamily);
        const os2 = font.tables.os2 as { usWeightClass?: number } | undefined;
        if (family) entries.push({ file, family, subfamily, weightClass: os2?.usWeightClass ?? 400 });
      } catch {
        // ไฟล์ที่ opentype.js อ่านไม่ได้ (เช่น .ttc) ข้ามไป
      }
    }
  }
  catalogCache.set(key, entries);
  return entries;
}

function toArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

function findFamily(entries: FontEntry[], family: string, weight: Weight): FontEntry | undefined {
  const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, '');
  const want = norm(family);
  const same = entries.filter((e) => norm(e.family) === want && !/italic|oblique/i.test(e.subfamily));
  if (same.length === 0) return undefined;
  const target = weight === 'bold' ? 700 : 400;
  return same.sort((a, b) => Math.abs(a.weightClass - target) - Math.abs(b.weightClass - target))[0];
}

export function resolveFont(family: string, weight: Weight, extraDirs: string[] = []): ResolvedFont {
  const entries = catalog(extraDirs);
  const exact = findFamily(entries, family, weight);
  if (exact) return { family: exact.family, file: exact.file, weight, fallback: false };
  for (const fb of FALLBACK_FAMILIES) {
    const e = findFamily(entries, fb, weight);
    if (e) return { family: e.family, file: e.file, weight, fallback: true };
  }
  throw new Error(`ไม่พบฟอนต์ "${family}" และไม่มีฟอนต์ไทยสำรอง (${FALLBACK_FAMILIES.join(', ')}) ในเครื่อง`);
}

const fontCache = new Map<string, opentype.Font>();

function loadFont(file: string): opentype.Font {
  let f = fontCache.get(file);
  if (!f) {
    f = opentype.parse(toArrayBuffer(readFileSync(file)));
    fontCache.set(file, f);
  }
  return f;
}

/**
 * ความกว้างของข้อความเป็นพิกเซลที่ขนาดฟอนต์ที่กำหนด
 * opentype.js ไม่ได้ shape อักษรไทยเต็มรูปแบบ แต่สระบน/ล่างและวรรณยุกต์มี advance = 0
 * จึงได้ค่าใกล้กับที่ libass วาดจริง (ต่างกันไม่กี่พิกเซล)
 */
export function measureText(file: string, text: string, sizePx: number): number {
  return loadFont(file).getAdvanceWidth(text, sizePx, { kerning: true });
}

/** ค่าวัดของฟอนต์ หน่วยเป็นสัดส่วนของ em */
export interface FontMetrics {
  /** \fs ของ libass = ความสูง winAscent+winDescent ไม่ใช่ em → ต้องคูณค่านี้เพื่อให้ได้ em เท่า px ที่ต้องการ */
  assScale: number;
  /** winAscent: จากขอบบนกล่องบรรทัดของ libass ถึง baseline */
  boxAscent: number;
  /** winDescent: จาก baseline ถึงขอบล่างกล่องบรรทัด */
  boxDescent: number;
  /** hhea ascender / descender: ขอบเขตที่ตัวอักษรไทย (รวมวรรณยุกต์) ใช้จริง */
  ascender: number;
  descender: number;
}

/**
 * Sarabun: winAscent+winDescent = 1.853 em → ถ้าใส่ \fs112 ตรงๆ ตัวอักษรจะเหลือ em ราว 60px
 * (วัดจริงด้วย libass 0.17.5: กว้าง 408px เทียบกับ 775px ที่ em 112px)
 */
export function fontMetrics(file: string): FontMetrics {
  const f = loadFont(file);
  const upem = f.unitsPerEm;
  const os2 = f.tables.os2 as unknown as { usWinAscent?: number; usWinDescent?: number } | undefined;
  const hhea = f.tables.hhea as unknown as { ascender: number; descender: number };
  const winA = os2?.usWinAscent || hhea.ascender;
  const winD = os2?.usWinDescent || -hhea.descender;
  return {
    assScale: (winA + winD) / upem,
    boxAscent: winA / upem,
    boxDescent: winD / upem,
    ascender: hhea.ascender / upem,
    descender: hhea.descender / upem,
  };
}
