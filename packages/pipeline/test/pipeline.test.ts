import { describe, expect, it } from 'vitest';
import { validateBlueprint } from '@vehok/blueprint';
import { alignToSilences, retimeBlueprint, spreadWords } from '../src/align.ts';
import { assColor, assTime, buildAss, escapeAss } from '../src/ass.ts';
import { cutsToShots } from '../src/indexer.ts';
import { LAYOUTS } from '../src/layout.ts';
import { chunkWords } from '../src/lines.ts';
import { sampleBlueprint } from '../src/sample.ts';
import { isBrokenCluster, segmentThaiWords, visibleLength } from '../src/thai.ts';

/** วัดความกว้างแบบประมาณ: ตัวอักษรที่มองเห็นตัวละ 60px */
const fakeMeasure = (t: string) => visibleLength(t) * 60;
const fakeFonts = { subtitle: 'Sub', cardBold: 'CardB', cardRegular: 'CardR' };
const fakeMeasures = { subtitle: fakeMeasure, cardBold: (t: string, s: number) => visibleLength(t) * s * 0.55, cardRegular: (t: string, s: number) => visibleLength(t) * s * 0.5 };

describe('thai', () => {
  it('ไม่ตัดสระ/วรรณยุกต์ออกจากพยัญชนะ และต่อกลับได้ข้อความเดิม', () => {
    const text = 'ก๋วยเตี๋ยว ที่นี่ ผู้ดูแลเครื่องยนต์เจ็ทใหม่ แล้วไปไหน';
    const words = segmentThaiWords(text);
    expect(words.join('')).toBe(text);
    for (const w of words) expect(isBrokenCluster(w)).toBe(false);
  });

  it('ไม่แยกคำที่พจนานุกรมตัดผิด หรือคำประสมที่แยกแล้วความหมายเพี้ยน', () => {
    const text = 'แล้วทิ้งลงคอนกรีต เหมือนรองเท้าแตะ รวมถึงใบถูก';
    const words = segmentThaiWords(text);
    expect(words.join('')).toBe(text);
    for (const w of ['คอนกรีต', 'รองเท้าแตะ', 'รวมถึง', 'ใบถูก']) {
      expect(words.some((t) => t.includes(w))).toBe(true);
    }
  });

  it('ตัวเลขพร้อมหน่วยนับเป็นคำเดียว', () => {
    const words = segmentThaiWords('ราคา $5,899 ลด 80% วันนี้').map((w) => w.trim());
    expect(words).toContain('$5,899');
    expect(words).toContain('80%');
  });
});

describe('lines', () => {
  it('ทุกบรรทัดกว้างไม่เกินกำหนด และไม่ทำคำหาย', () => {
    const words = spreadWords('คุณรู้ไหมว่าใบพัดในเครื่องยนต์เจ็ท ทำงานอยู่ในความร้อนที่สูงกว่าจุดหลอมเหลวของตัวมันเอง', 0, 6000);
    const lines = chunkWords(words, fakeMeasure, { maxWidth: 788 });
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(fakeMeasure(l.words.map((w) => w.text).join('').trim())).toBeLessThanOrEqual(788);
    expect(lines.flatMap((l) => l.words).length).toBe(words.length);
  });
});

describe('lines: คำละตินยาวเกินบรรทัด', () => {
  it('แยก camelCase ที่ตัวพิมพ์ใหญ่ และเวลาต่อกันครบ', () => {
    const lines = chunkWords([{ text: 'AndroidHeadlines ', start_ms: 1000, end_ms: 2600 }], fakeMeasure, { maxWidth: 600 });
    const words = lines.flatMap((l) => l.words);
    expect(words.map((w) => w.text.trim())).toEqual(['Android', 'Headlines']);
    expect(words[0].start_ms).toBe(1000);
    expect(words[1].start_ms).toBe(words[0].end_ms);
    expect(words[1].end_ms).toBe(2600);
  });
});

describe('ass', () => {
  it('แปลงสีและเวลาเป็นรูปแบบของ ASS', () => {
    expect(assColor('#FFD400')).toBe('&H0000D4FF&');
    expect(assColor('#000000', 0.85)).toBe('&H26000000&');
    expect(assTime(61_239)).toBe('0:01:01.23');
    expect(escapeAss('a{b}\\c')).toBe('a｛b｝＼c');
  });

  it('ซับคาราโอเกะ: 1 event ต่อคำ ไม่เกยกัน ไฮไลต์ทีละคำ และไม่มีซับในช่วงค้างท้าย', () => {
    const bp = sampleBlueprint(1);
    const { text } = buildAss(bp, LAYOUTS.plainsight_v3_3, fakeFonts, fakeMeasures);
    const subs = text.split('\n').filter((l) => l.startsWith('Dialogue: 10,'));
    const words = bp.timeline.flatMap((s) => s.subtitle_lines.flatMap((l) => l.words));
    expect(subs.length).toBeGreaterThanOrEqual(words.length);
    const toMs = (t: string) => {
      const [h, m, s] = t.split(':');
      return (Number(h) * 3600 + Number(m) * 60 + Number(s)) * 1000;
    };
    let prevEnd = 0;
    for (const line of subs) {
      const [, start, end] = line.split(',');
      expect(toMs(start)).toBeGreaterThanOrEqual(prevEnd - 1);
      expect(toMs(end)).toBeLessThanOrEqual(bp.audio.voice_duration_ms);
      prevEnd = toMs(end);
      expect((line.match(/\\1c&H00D4FF&/g) ?? []).length).toBeLessThanOrEqual(1);
    }
  });

  it('การ์ดหัวข้ออยู่ในกรอบ x60–800 และแสดงตลอดคลิป', () => {
    const bp = sampleBlueprint(1);
    const { text } = buildAss(bp, LAYOUTS.plainsight_v3_3, fakeFonts, fakeMeasures);
    const card = text.split('\n').find((l) => l.includes(',Card,') && l.includes('\\an4'));
    expect(card).toBeDefined();
    expect(card).toContain(`,${assTime(bp.duration_ms)},`);
    expect(card).toContain('\\pos(96,170)');
  });
});

describe('indexer', () => {
  it('รวมช็อตที่สั้นเกิน และซอยช็อตที่ยาวเกิน', () => {
    const spans = cutsToShots([500, 4000, 4300, 30_000], 40_000, 1200, 8000);
    expect(spans[0][0]).toBe(0);
    expect(spans[spans.length - 1][1]).toBe(40_000);
    for (const [a, b] of spans) {
      expect(b - a).toBeGreaterThanOrEqual(1200);
      expect(b - a).toBeLessThanOrEqual(8000);
    }
    for (let i = 1; i < spans.length; i++) expect(spans[i][0]).toBe(spans[i - 1][1]);
  });
});

describe('align', () => {
  it('เลือกจุดหายใจที่ใกล้รอยต่อที่คาด แล้ว Blueprint ที่จับเวลาใหม่ยังผ่าน schema', () => {
    const bp = sampleBlueprint(1);
    const texts = bp.timeline.map((s) => s.text);
    const voiceMs = 30_000;
    // จุดหายใจจริง 3 จุด + จุดเงียบหลอกสั้น ๆ กลางย่อหน้าแรก
    const silences = [
      { start_ms: 0, end_ms: 150 },
      { start_ms: 2000, end_ms: 2150 },
      { start_ms: 6500, end_ms: 7000 },
      { start_ms: 15_000, end_ms: 15_500 },
      { start_ms: 22_000, end_ms: 22_450 },
      { start_ms: 29_800, end_ms: 30_000 },
    ];
    const r = alignToSilences(texts, voiceMs, silences, fakeMeasure, 788);
    expect(r.matched).toBe(true);
    expect(r.paragraphs.map((p) => p.speech_end_ms)).toEqual([6500, 15_000, 22_000, 29_800]);
    const next = retimeBlueprint(bp, r);
    expect(validateBlueprint(next)).toEqual({ ok: true, errors: [] });
    expect(next.duration_ms).toBe(voiceMs + bp.end_hold.duration_ms);
  });
});
