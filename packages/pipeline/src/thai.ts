/**
 * ตัดคำภาษาไทยด้วย Intl.Segmenter แล้วรวมชิ้นที่ผิดหลักกลับเข้าคำก่อนหน้า
 * (กติกาเดียวกับม็อกอัป apps/desktop-ui/src/lib/thai.ts)
 *
 * ขอบคำต้องไม่แยกพยัญชนะออกจากสระบน/ล่าง วรรณยุกต์ ไม้ไต่คู้ การันต์
 * และสระหน้า เ แ โ ใ ไ ต้องอยู่กับพยัญชนะถัดไป
 */
const COMBINING = '\u0E31\u0E34-\u0E3A\u0E47-\u0E4E';
const STARTS_WITH_DEPENDENT = new RegExp(`^[${COMBINING}\u0E30\u0E32\u0E33\u0E45\u0E46]`);
const ENDS_WITH_LEADING_VOWEL = /[\u0E40-\u0E44]$/;
const PUNCT_ONLY = /^[\p{P}\p{S}]+$/u;
const CURRENCY_ONLY = /^\p{Sc}+$/u;
const INVISIBLE = new RegExp(`[${COMBINING}\\s]`, 'g');

const segmenter = new Intl.Segmenter('th', { granularity: 'word' });

/**
 * คำที่ต้องอยู่ด้วยกันเสมอ: พจนานุกรมของ Intl.Segmenter ตัดผิด (คอนกรีต → คอ|นก|รีต)
 * หรือคำประสม/วลีที่แยกบรรทัดแล้วอ่านผิดความหมาย (รองเท้า|แตะ, รวม|ถึง)
 * เพิ่มคำของช่องหรือของตอนได้ด้วย addThaiWords()
 */
const KEEP_TOGETHER = new Set<string>([
  'คอนกรีต', 'อะลูมิเนียม', 'อะลูมิเนียม', 'เซนติเมตร', 'มิลลิเมตร', 'กิโลกรัม', 'ออสเตรเลีย',
  'รองเท้าแตะ', 'กระเป๋าเดินทาง', 'รวมถึง', 'ส่วนตัว', 'ส่วนใหญ่', 'ใบถูก', 'ใบแพง',
  'โพลีคาร์บอเนต', 'อะโนไดซ์', 'แบตเตอรี่', 'เทอร์ไบน์',
]);

export function addThaiWords(words: Iterable<string>): void {
  for (const w of words) if (w.trim()) KEEP_TOGETHER.add(w.trim());
}

/** รวมชิ้นที่คร่อมคำใน KEEP_TOGETHER ให้เป็นชิ้นเดียว (ข้อความรวมยังเท่าเดิมทุกตัวอักษร) */
function mergeKeepTogether(tokens: string[]): string[] {
  const text = tokens.join('');
  // ขอบเขตระหว่างชิ้น i กับ i+1 อยู่ที่ตำแหน่ง ends[i]
  const ends: number[] = [];
  let pos = 0;
  for (const t of tokens) ends.push((pos += t.length));
  const joinAfter = new Set<number>();
  for (const word of KEEP_TOGETHER) {
    for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
      const stop = at + word.length;
      ends.forEach((e, i) => {
        if (e > at && e < stop) joinAfter.add(i);
      });
    }
  }
  const out: string[] = [];
  tokens.forEach((t, i) => {
    if (i > 0 && joinAfter.has(i - 1)) out[out.length - 1] += t;
    else out.push(t);
  });
  return out;
}

/**
 * คืนรายการคำที่ต่อกันแล้วได้ข้อความเดิมทุกตัวอักษร
 * - ช่องว่างและเครื่องหมายวรรคตอนเกาะท้ายคำก่อนหน้า
 * - สัญลักษณ์เงินเกาะหน้าตัวเลขที่ตามมา และตัวเลขพร้อมหน่วยนับเป็นคำเดียว ($5,899 · 80%)
 * - คำใน KEEP_TOGETHER ไม่ถูกแยก
 */
export function segmentThaiWords(text: string): string[] {
  return mergeKeepTogether(segmentRaw(text));
}

function segmentRaw(text: string): string[] {
  const out: string[] = [];
  for (const { segment } of segmenter.segment(text)) {
    const last = out[out.length - 1];
    if (last === undefined) {
      out.push(segment);
      continue;
    }
    const lastHasSpace = /\s$/.test(last);
    const glue =
      /^\s+$/.test(segment) ||
      (!lastHasSpace && CURRENCY_ONLY.test(last)) ||
      (!lastHasSpace && PUNCT_ONLY.test(segment) && !CURRENCY_ONLY.test(segment)) ||
      (!lastHasSpace && PUNCT_ONLY.test(last) && !CURRENCY_ONLY.test(last) && /^[“"'(\[]+$/u.test(last)) ||
      STARTS_WITH_DEPENDENT.test(segment) ||
      ENDS_WITH_LEADING_VOWEL.test(last) ||
      (!lastHasSpace && /\d$/.test(last) && /^[\d.,%]/.test(segment));
    if (glue) out[out.length - 1] = last + segment;
    else out.push(segment);
  }
  return out;
}

/** จำนวนตัวอักษรที่กินความกว้างจริง (ไม่นับสระบน/ล่าง วรรณยุกต์ และช่องว่าง) */
export function visibleLength(text: string): number {
  return text.replace(INVISIBLE, '').length;
}

/** true ถ้าคำเริ่มด้วยสระ/วรรณยุกต์ที่ต้องเกาะตัวหน้า หรือจบด้วยสระหน้า = ตัดคำผิด */
export function isBrokenCluster(word: string): boolean {
  return STARTS_WITH_DEPENDENT.test(word) || ENDS_WITH_LEADING_VOWEL.test(word.trimEnd());
}
