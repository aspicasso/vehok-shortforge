/**
 * สร้างไฟล์ .ass จาก Blueprint: การ์ดหัวข้อ, การ์ดข้อมูล, ซับคาราโอเกะ (ทีละคำ) และลายน้ำ
 * libass 0.17 ของ FFmpeg 9 วาดสระ/วรรณยุกต์ไทยซ้อนถูกต้อง (ทดสอบ ก๋วยเตี๋ยว ที่ นี้ ผู้ ปั้น แล้ว)
 */
import type { Blueprint, SubtitleLine } from '@vehok/blueprint';
import type { LayoutPreset } from './layout.ts';
import type { FontMetrics } from './fonts.ts';
import { refitLines, type Measure } from './lines.ts';

export interface AssFonts {
  /** ชื่อ family ตามที่อยู่ในไฟล์ฟอนต์ */
  subtitle: string;
  cardBold: string;
  cardRegular: string;
}

export interface AssMeasures {
  subtitle: Measure;
  cardBold: (text: string, size: number) => number;
  cardRegular: (text: string, size: number) => number;
  /** ค่าวัดฟอนต์ (จาก fontMetrics) ใช้แปลงขนาด px เป็น \fs ของ libass · ไม่ใส่ = ถือว่า \fs เท่ากับ em */
  metrics?: { subtitle: FontMetrics; cardBold: FontMetrics; cardRegular: FontMetrics };
}

const NEUTRAL: FontMetrics = { assScale: 1, boxAscent: 0.8, boxDescent: 0.2, ascender: 0.8, descender: -0.2 };

/** ขนาด em ที่ต้องการ (px) → ค่า \fs ของ libass */
const fsFor = (m: FontMetrics, px: number) => Math.round(px * m.assScale * 10) / 10;

export interface AssResult {
  text: string;
  warnings: string[];
  /** จำนวนบรรทัดซับที่ยาวเกินแล้วถูกแบ่งใหม่ */
  splitLines: number;
}

/** #RRGGBB → &HAABBGGRR& (alpha 0 = ทึบ) */
export function assColor(hex: string, opacity = 1): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`สีไม่ถูกต้อง: ${hex}`);
  const a = Math.round((1 - opacity) * 255);
  const h = (n: number | string) => (typeof n === 'number' ? n.toString(16) : n).padStart(2, '0').toUpperCase();
  return `&H${h(a)}${h(m[3])}${h(m[2])}${h(m[1])}&`;
}

/** สีอย่างเดียว ไม่มี alpha สำหรับแท็ก \c */
function tagColor(hex: string): string {
  return assColor(hex).replace(/^&H00/, '&H');
}

function alphaTag(opacity: number): string {
  return `&H${Math.round((1 - opacity) * 255).toString(16).padStart(2, '0').toUpperCase()}&`;
}

/** มิลลิวินาที → H:MM:SS.cc (ปัดลงเป็นเซนติวินาที ให้ event ที่ต่อกันไม่เกยกัน) */
export function assTime(ms: number): string {
  const cs = Math.max(0, Math.floor(ms / 10));
  const h = Math.floor(cs / 360000);
  const m = Math.floor(cs / 6000) % 60;
  const s = Math.floor(cs / 100) % 60;
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

/** กันตัวอักษรที่ libass ตีความเป็นแท็ก */
export function escapeAss(text: string): string {
  return text.replace(/\\/g, '＼').replace(/\{/g, '｛').replace(/\}/g, '｝').replace(/\r?\n/g, ' ');
}

/** path วาดสี่เหลี่ยมมุมมน สำหรับ \p1 (จุดเริ่มที่มุมซ้ายบน) */
export function roundedRect(w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  const k = rr * 0.5523;
  const n = (v: number) => Math.round(v * 10) / 10;
  if (rr === 0) return `m 0 0 l ${n(w)} 0 l ${n(w)} ${n(h)} l 0 ${n(h)}`;
  return [
    `m ${n(rr)} 0`,
    `l ${n(w - rr)} 0`,
    `b ${n(w - rr + k)} 0 ${n(w)} ${n(rr - k)} ${n(w)} ${n(rr)}`,
    `l ${n(w)} ${n(h - rr)}`,
    `b ${n(w)} ${n(h - rr + k)} ${n(w - rr + k)} ${n(h)} ${n(w - rr)} ${n(h)}`,
    `l ${n(rr)} ${n(h)}`,
    `b ${n(rr - k)} ${n(h)} 0 ${n(h - rr + k)} 0 ${n(h - rr)}`,
    `l 0 ${n(rr)}`,
    `b 0 ${n(rr - k)} ${n(rr - k)} 0 ${n(rr)} 0`,
  ].join(' ');
}

interface Ev {
  layer: number;
  start: number;
  end: number;
  style: string;
  text: string;
}

function dialogue(e: Ev): string {
  return `Dialogue: ${e.layer},${assTime(e.start)},${assTime(e.end)},${e.style},,0,0,0,,${e.text}`;
}

const shape = (x: number, y: number, path: string, color: string, opacity: number) =>
  `{\\an7\\pos(${x},${y})\\p1\\bord0\\shad0\\1c${tagColor(color)}\\1a${alphaTag(opacity)}}${path}{\\p0}`;

/**
 * \an4/\an5 จัดกึ่งกลางที่กล่องบรรทัดของ libass (winAscent..winDescent) ซึ่งไม่สมมาตรกับตัวอักษรจริง
 * คืนระยะที่ต้องเลื่อน pos ลง เพื่อให้กึ่งกลาง ascender..descender อยู่ตรงจุดที่ต้องการ
 */
function centerShift(m: FontMetrics, px: number): number {
  const boxCenter = (m.boxAscent - m.boxDescent) / 2; // เหนือ baseline
  const glyphCenter = (m.ascender + m.descender) / 2;
  return (boxCenter - glyphCenter) * px;
}

/** ข้อความกว้างเกินที่ว่าง → บีบแนวนอน (ใช้กับการ์ดเท่านั้น ซับห้ามบีบ) */
function fitScale(width: number, room: number): string {
  if (width <= room || width <= 0) return '';
  return `\\fscx${Math.max(60, Math.floor((room / width) * 100))}`;
}

export function buildAss(bp: Blueprint, preset: LayoutPreset, fonts: AssFonts, measure: AssMeasures): AssResult {
  const st = bp.styling;
  const warnings: string[] = [];
  const total = bp.duration_ms;
  const voice = bp.audio.voice_duration_ms;
  const sub = preset.subtitle;
  const events: Ev[] = [];
  const mS = measure.metrics?.subtitle ?? NEUTRAL;
  const mB = measure.metrics?.cardBold ?? NEUTRAL;
  const mR = measure.metrics?.cardRegular ?? NEUTRAL;

  // ---- การ์ดหัวข้อ (ซ้ายบน แสดงตลอดคลิปรวมช่วงค้างท้าย) ----
  if (st.topic_card.enabled && st.topic_card.text.trim() && preset.topicCard) {
    const c = preset.topicCard;
    const text = st.topic_card.text.trim();
    const room = c.maxRight - c.x - c.padLeft - c.padRight;
    const tw = measure.cardBold(text, c.fontSize);
    if (tw > room) warnings.push(`ชื่อการ์ดหัวข้อ "${text}" ยาวเกินกรอบ ถูกบีบแนวนอน (ควรไม่เกิน 12 ตัวอักษร)`);
    const boxW = Math.min(c.maxRight - c.x, Math.ceil(Math.min(tw, room)) + c.padLeft + c.padRight);
    events.push({ layer: 1, start: 0, end: total, style: 'Shape', text: shape(c.x, c.y, roundedRect(boxW, c.h, 10), '#000000', 0.85) });
    events.push({ layer: 2, start: 0, end: total, style: 'Shape', text: shape(c.x, c.y, roundedRect(c.bar, c.h, 0), st.primary_color, 1) });
    events.push({
      layer: 3,
      start: 0,
      end: total,
      style: 'Card',
      // \an4 = กึ่งกลางกล่องบรรทัดของ libass; เลื่อนให้กึ่งกลางของตัวอักษรจริง (ascender..descender) อยู่กลางกล่องการ์ด
      text: `{\\an4\\pos(${c.x + c.padLeft},${Math.round(c.y + c.h / 2 + centerShift(mB, c.fontSize))})\\fs${fsFor(mB, c.fontSize)}${fitScale(tw, room)}}${escapeAss(text)}`,
    });
  }

  // ---- แถบหัวข้อเต็มความกว้าง (top_title_bar) ----
  if (preset.titleBar) {
    const tb = preset.titleBar;
    const text = (st.topic_card.text || bp.title).trim();
    const tw = measure.cardBold(text, tb.fontSize);
    events.push({ layer: 1, start: 0, end: total, style: 'Shape', text: shape(0, 0, roundedRect(1080, tb.h, 0), st.primary_color, 1) });
    events.push({
      layer: 3,
      start: 0,
      end: total,
      style: 'Card',
      text: `{\\an5\\pos(540,${Math.round(tb.h / 2 + 30 + centerShift(mB, tb.fontSize))})\\fs${fsFor(mB, tb.fontSize)}\\bord0\\shad0\\1c&H000000&${fitScale(tw, 960)}}${escapeAss(text)}`,
    });
  }

  // ---- การ์ดข้อมูล (ทับภาพกลาง ชิดซ้าย) ----
  for (const card of bp.info_cards) {
    const lim = preset.infoCard;
    const x = Math.max(lim.minX, card.anchor.x);
    const pad = 28;
    const bar = 6;
    const headSize = 64;
    const bodySize = 46;
    const room = lim.maxRight - x - pad * 2 - bar;
    const rows: { text: string; size: number; bold: boolean; color: string }[] = [];
    if (card.heading) rows.push({ text: card.heading, size: headSize, bold: true, color: st.primary_color });
    for (const part of card.body.split(/\n/)) rows.push({ text: part, size: bodySize, bold: false, color: '#FFFFFF' });
    const widths = rows.map((r) => (r.bold ? measure.cardBold : measure.cardRegular)(r.text, r.size));
    const contentW = Math.min(room, Math.ceil(Math.max(...widths)));
    const met = rows.map((r) => (r.bold ? mB : mR));
    // แต่ละแถวสูงเท่าที่ตัวอักษรไทยใช้จริง (ascender..descender) + ช่องไฟ 15% ระหว่างแถว
    const gap = rows.map((r) => Math.round(r.size * 0.15));
    const lineH = rows.map((r, i) => Math.round(r.size * (met[i].ascender - met[i].descender)));
    const boxH = pad * 2 + lineH.reduce((a, b) => a + b, 0) + gap.slice(1).reduce((a, b) => a + b, 0);
    let y = Math.min(Math.max(lim.minY, card.anchor.y), lim.maxBottom - boxH);
    if (y < lim.minY) {
      warnings.push(`การ์ดข้อมูล ${card.id} สูงเกินพื้นที่ภาพกลาง`);
      y = lim.minY;
    }
    const boxW = contentW + pad * 2 + bar;
    events.push({ layer: 4, start: card.start_ms, end: card.end_ms, style: 'Shape', text: shape(x, y, roundedRect(boxW, boxH, 12), '#0B0D12', 0.78) });
    events.push({ layer: 5, start: card.start_ms, end: card.end_ms, style: 'Shape', text: shape(x, y, roundedRect(bar, boxH, 0), st.primary_color, 1) });
    let ty = y + pad;
    rows.forEach((r, i) => {
      if (i > 0) ty += gap[i];
      const style = r.bold ? 'Card' : 'CardBody';
      // \an7 วางขอบบนของกล่องบรรทัด libass (winAscent เหนือ baseline) → คำนวณจาก baseline ที่ต้องการ
      const baseline = ty + r.size * met[i].ascender;
      const top = Math.round(baseline - r.size * met[i].boxAscent);
      events.push({
        layer: 6,
        start: card.start_ms,
        end: card.end_ms,
        style,
        text: `{\\an7\\pos(${x + bar + pad},${top})\\fs${fsFor(met[i], r.size)}\\bord0\\shad0\\1c${tagColor(r.color)}${fitScale(widths[i], room)}}${escapeAss(r.text)}`,
      });
      ty += lineH[i];
    });
    if (y + boxH > preset.safeBottom) warnings.push(`การ์ดข้อมูล ${card.id} ล้นเส้นปลอดภัย y${preset.safeBottom}`);
  }

  // ---- ซับคาราโอเกะ: บรรทัดเดียว คำที่กำลังพูดเป็นสีไฮไลต์ พูดผ่านแล้วกลับเป็นสีปกติ ----
  let splitLines = 0;
  if (st.cc.enabled) {
    const maxWidth = sub.maxX - sub.minX - sub.outline * 2;
    const base = tagColor(st.cc.base_color);
    const hi = tagColor(st.cc.highlight_color);
    const baselineY = Math.min(st.cc.baseline_y, preset.safeBottom - 20);
    const lines: SubtitleLine[] = [];
    for (const seg of bp.timeline) {
      const r = refitLines(seg.subtitle_lines, measure.subtitle, { maxWidth });
      splitLines += r.split;
      lines.push(...r.lines);
    }
    if (splitLines > 0) warnings.push(`ซับ ${splitLines} บรรทัดกว้างเกิน ${maxWidth}px จึงแบ่งเป็นท่อนใหม่ที่ขอบคำ (ไม่ลดขนาดฟอนต์)`);

    const pos = `{\\an2\\pos(${sub.centerX},${baselineY})}`;
    for (const line of lines) {
      const words = line.words.map((w) => escapeAss(w.text));
      const render = (k: number) =>
        pos + words.map((t, i) => (i === k && st.cc.style === 'word_highlight' ? `{\\1c${hi}}${t}{\\1c${base}}` : t)).join('');
      const first = line.words[0];
      if (st.cc.style === 'static' || first.start_ms > line.start_ms) {
        events.push({ layer: 10, start: line.start_ms, end: st.cc.style === 'static' ? line.end_ms : first.start_ms, style: 'Sub', text: render(-1) });
      }
      if (st.cc.style === 'word_highlight') {
        line.words.forEach((w, k) => {
          const end = k < line.words.length - 1 ? line.words[k + 1].start_ms : Math.max(line.end_ms, w.end_ms);
          events.push({ layer: 10, start: w.start_ms, end: Math.min(end, voice), style: 'Sub', text: render(k) });
        });
      }
      const width = measure.subtitle(line.words.map((w) => w.text).join('').trim());
      if (width > maxWidth) warnings.push(`คำเดียวกว้างเกินบรรทัด: "${line.words.map((w) => w.text).join('')}"`);
    }
  }

  // ---- ลายน้ำ (แผน Free Trial) ----
  if (st.watermark.enabled && st.watermark.text) {
    events.push({ layer: 20, start: 0, end: total, style: 'Watermark', text: `{\\an9\\pos(1040,${preset.topicCard ? 262 : 330})}${escapeAss(st.watermark.text)}` });
  }

  const outline = assColor(st.cc.outline_color);
  const header = [
    '[Script Info]',
    `Title: ${escapeAss(bp.title)}`,
    'ScriptType: v4.00+',
    'PlayResX: 1080',
    'PlayResY: 1920',
    'ScaledBorderAndShadow: yes',
    'WrapStyle: 2',
    'YCbCr Matrix: TV.709',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Sub,${fonts.subtitle},${fsFor(mS, sub.fontSize)},${assColor(st.cc.base_color)},${assColor(st.cc.highlight_color)},${outline},&H66000000&,-1,0,0,0,100,100,0,0,1,${sub.outline},${sub.shadow},2,0,0,0,1`,
    `Style: Card,${fonts.cardBold},60,&H00FFFFFF&,&H00FFFFFF&,&H00000000&,&H00000000&,-1,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
    `Style: CardBody,${fonts.cardRegular},40,&H00FFFFFF&,&H00FFFFFF&,&H00000000&,&H00000000&,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
    `Style: Shape,${fonts.cardBold},20,&H00FFFFFF&,&H00FFFFFF&,&H00000000&,&H00000000&,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
    `Style: Watermark,${fonts.cardBold},30,&H80FFFFFF&,&H80FFFFFF&,&H80000000&,&H00000000&,-1,0,0,0,100,100,0,0,1,2,0,9,0,0,0,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const body = events.filter((e) => e.end > e.start).sort((a, b) => a.start - b.start || a.layer - b.layer).map(dialogue);
  return { text: [...header, ...body, ''].join('\n'), warnings, splitLines };
}
