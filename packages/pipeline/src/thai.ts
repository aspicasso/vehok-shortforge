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
 * คืนรายการคำที่ต่อกันแล้วได้ข้อความเดิมทุกตัวอักษร
 * - ช่องว่างและเครื่องหมายวรรคตอนเกาะท้ายคำก่อนหน้า
 * - สัญลักษณ์เงินเกาะหน้าตัวเลขที่ตามมา และตัวเลขพร้อมหน่วยนับเป็นคำเดียว ($5,899 · 80%)
 */
export function segmentThaiWords(text: string): string[] {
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
