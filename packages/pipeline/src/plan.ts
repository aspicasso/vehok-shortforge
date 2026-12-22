/**
 * แพ็กเกจ (Basic / Pro) สูตรแต่ง และเครดิต
 *
 * ตอนนี้เป็นตารางในโปรแกรม (ยังไม่มีหลังบ้าน): แพ็กเกจสลับได้ในหน้าตั้งค่าเพื่อทดสอบ และเครดิตนับในเครื่อง
 * เมื่อมีหลังบ้าน ให้หลังบ้านส่งตารางรูปเดียวกันนี้มาแทน (PLANS, FORMULAS) ปุ่มในหน้าจอล็อกตามตารางอยู่แล้ว
 * ราคาเป็นตัวเลขเสนอ แก้ได้ที่ไฟล์นี้ที่เดียว
 */

export type PlanId = 'basic' | 'pro';
export type WriterModel = 'claude-sonnet-5-5' | 'claude-opus-5-5';

export interface Plan {
  id: PlanId;
  name: string;
  /** บาทต่อเดือน (ราคาเสนอ) */
  priceThb: number;
  /** เครดิตต่อเดือน: ใช้ตอนแต่งบทเต็ม */
  monthlyCredits: number;
  /** จำนวนช่องที่รวมในแพ็กเกจ */
  channels: number;
  /** โมเดลแต่งบทเต็มที่เลือกได้ */
  models: WriterModel[];
  /** พิมพ์คำสั่งเพิ่มเติมตอนแต่งบท */
  customNote: boolean;
  /** แก้คาแรกเตอร์ของช่อง และใช้ไฟล์กฎของตัวเอง */
  customCharacter: boolean;
  /** เสียง ElevenLabs (API key ของผู้ใช้เอง) */
  elevenlabs: boolean;
  /** เปิด-ปิด ซับ การ์ด โลโก้ ตอนตัดต่อ */
  renderToggles: boolean;
}

export const PLANS: Record<PlanId, Plan> = {
  basic: {
    id: 'basic',
    name: 'Basic',
    priceThb: 390,
    monthlyCredits: 30,
    channels: 1,
    models: ['claude-sonnet-5-5'],
    customNote: false,
    customCharacter: false,
    elevenlabs: false,
    renderToggles: false,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceThb: 990,
    monthlyCredits: 120,
    channels: 3,
    models: ['claude-sonnet-5-5', 'claude-opus-5-5'],
    customNote: true,
    customCharacter: true,
    elevenlabs: true,
    renderToggles: true,
  },
};

/** ราคาเพิ่มช่อง 1 ช่อง บาทต่อเดือน (ราคาเสนอ) */
export const EXTRA_CHANNEL_THB = 290;

/** เครดิตที่หักต่อการแต่งบทเต็ม 1 เรื่อง (การหาเรื่องแบบย่อไม่หักเครดิต) */
export const CREDIT_COST: Record<WriterModel, number> = { 'claude-sonnet-5-5': 1, 'claude-opus-5-5': 3 };

export const MODEL_LABEL: Record<WriterModel, string> = { 'claude-sonnet-5-5': 'Sonnet (มาตรฐาน)', 'claude-opus-5-5': 'Opus (ละเอียดสุด)' };

/** โมเดลสำหรับขั้นหาเรื่องแบบย่อ: ถูกและเร็ว */
export const IDEA_MODEL: WriterModel = 'claude-sonnet-5-5';

export interface Formula {
  /** ชื่อประเภทที่ใช้ในบท (บรรทัด "ประเภท:") */
  name: string;
  hint: string;
  /** แพ็กเกจขั้นต่ำที่ใช้ได้ */
  minPlan: PlanId;
}

/** สูตรแต่งของช่อง: เพิ่มสูตรใหม่ที่นี่ (หรือให้หลังบ้านส่งมา) แล้วปุ่มจะขึ้นเอง */
export const FORMULAS: Formula[] = [
  { name: 'สาระ', hint: 'ตอบคำถามเดียวด้วยข้อเท็จจริง', minPlan: 'basic' },
  { name: 'ดราม่า', hint: 'เล่าความขัดแย้งหรือจุดพลิก', minPlan: 'pro' },
  { name: 'เตือนระวัง', hint: 'เตือนสิ่งที่คนมักพลาด', minPlan: 'pro' },
  { name: 'แนะนำการซื้อ', hint: 'ช่วยตัดสินใจก่อนซื้อ', minPlan: 'pro' },
];

export const DEFAULT_CHARACTER =
  'ผู้บรรยายสารคดีสั้นภาษาไทย น้ำเสียงเป็นกันเองแต่แม่นข้อมูล พูดประโยคสั้น ตรงประเด็น ไม่ใช้คำหยาบ ไม่เชียร์ขายของ และไม่พูดเกินข้อมูลที่มีในบทต้นทาง';

export const planAllows = (plan: PlanId, min: PlanId) => plan === 'pro' || min === 'basic';
