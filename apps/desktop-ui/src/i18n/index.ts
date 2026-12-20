/**
 * ข้อความ UI ทั้งหมดอยู่ที่ i18n/th.ts ที่เดียว
 * เพิ่มภาษาอังกฤษภายหลังได้โดยสร้าง en.ts ที่มีชนิด `Strings` เดียวกัน แล้วสลับตรงนี้
 */
import { th } from './th';

export type Strings = typeof th;
export const t: Strings = th;
