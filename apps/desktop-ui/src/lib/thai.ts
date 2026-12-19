/**
 * ตัดคำภาษาไทยสำหรับซับคาราโอเกะ
 * ใช้ Intl.Segmenter('th') แล้วตรวจซ้ำอีกชั้นว่าไม่มีคำไหนถูกตัดแยกพยัญชนะออกจากสระ/วรรณยุกต์
 */

/** สระบน/ล่าง วรรณยุกต์ และเครื่องหมายที่ต้องเกาะพยัญชนะตัวหน้า */
const COMBINING = '\u0E31\u0E34-\u0E3A\u0E47-\u0E4E';
const STARTS_WITH_DEPENDENT = new RegExp(`^[${COMBINING}\u0E30\u0E32\u0E33\u0E45\u0E46]`); // + ะ า ำ ๅ ๆ
const ENDS_WITH_LEADING_VOWEL = /[\u0E40-\u0E44]$/; // เ แ โ ใ ไ ต้องมีพยัญชนะตามหลัง
const NO_WORD_CHARS = /^[\s\p{P}\p{S}]+$/u;
const INVISIBLE = new RegExp(`[${COMBINING}\\s]`, 'g');

const segmenter = new Intl.Segmenter('th', { granularity: 'word' });

/**
 * คืนรายการคำที่ต่อกันแล้วได้ข้อความเดิมทุกตัวอักษร
 * ช่องว่างและเครื่องหมายวรรคตอนจะเกาะท้ายคำก่อนหน้า
 */
export function segmentThaiWords(text: string): string[] {
  const out: string[] = [];
  for (const { segment } of segmenter.segment(text)) {
    const prev = out[out.length - 1];
    const glue =
      prev !== undefined &&
      (NO_WORD_CHARS.test(segment) ||
        NO_WORD_CHARS.test(prev) ||
        STARTS_WITH_DEPENDENT.test(segment) ||
        ENDS_WITH_LEADING_VOWEL.test(prev));
    if (glue) out[out.length - 1] = prev + segment;
    else out.push(segment);
  }
  return out;
}

/** จำนวนตัวอักษรที่กินความกว้างจริง (ไม่นับสระบน/ล่าง วรรณยุกต์ และช่องว่าง) */
export function visibleLength(text: string): number {
  return text.replace(INVISIBLE, '').length;
}

/** true ถ้าคำเริ่มด้วยสระ/วรรณยุกต์ที่ต้องเกาะตัวหน้า = ตัดคำผิด */
export function isBrokenCluster(word: string): boolean {
  return STARTS_WITH_DEPENDENT.test(word) || ENDS_WITH_LEADING_VOWEL.test(word.trimEnd());
}
