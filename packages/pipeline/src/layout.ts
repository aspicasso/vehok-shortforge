/**
 * ตำแหน่งขององค์ประกอบในแต่ละเลย์เอาต์ บนเฟรม 1080x1920
 * Blueprint เก็บแค่ชื่อเลย์เอาต์ ส่วนพิกเซลอยู่ที่นี่ (เปลี่ยนสเปกได้โดยไม่ต้องแก้ Blueprint)
 */
import type { Layout } from '@vehok/blueprint';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutPreset {
  /** ภาพจากคลิปต้นฉบับ */
  picture: Box;
  /** ชั้นล่างสุด: ภาพนิ่งที่ผู้ใช้ให้มา / ภาพเดียวกันเบลอ / สีพื้น */
  background: 'image' | 'blur' | 'solid';
  topicCard: {
    x: number;
    y: number;
    h: number;
    maxRight: number;
    bar: number;
    fontSize: number;
    padLeft: number;
    padRight: number;
  } | null;
  /** แถบหัวข้อสีแบรนด์เต็มความกว้างด้านบน (เลย์เอาต์ top_title_bar) */
  titleBar: { h: number; fontSize: number } | null;
  subtitle: { centerX: number; minX: number; maxX: number; fontSize: number; outline: number; shadow: number };
  infoCard: { minX: number; maxRight: number; minY: number; maxBottom: number };
  /** ห้ามมีตัวอักษรต่ำกว่าเส้นนี้ (ชื่อคลิปและปุ่มของ Shorts ทับ) */
  safeBottom: number;
}

const SUB = { fontSize: 112, outline: 6, shadow: 3 };
const TOPIC_CARD = { x: 60, y: 120, h: 100, maxRight: 800, bar: 8, fontSize: 60, padLeft: 36, padRight: 32 };

export const LAYOUTS: Record<Layout, LayoutPreset> = {
  // สเปก Plainsight V.3.3
  plainsight_v3_3: {
    picture: { x: 0, y: 300, w: 1080, h: 1080 },
    background: 'image',
    topicCard: TOPIC_CARD,
    titleBar: null,
    subtitle: { centerX: 480, minX: 80, maxX: 880, ...SUB },
    infoCard: { minX: 60, maxRight: 900, minY: 340, maxBottom: 1340 },
    safeBottom: 1520,
  },
  full_crop: {
    picture: { x: 0, y: 0, w: 1080, h: 1920 },
    background: 'solid',
    topicCard: TOPIC_CARD,
    titleBar: null,
    subtitle: { centerX: 540, minX: 90, maxX: 990, ...SUB },
    infoCard: { minX: 60, maxRight: 900, minY: 300, maxBottom: 1340 },
    safeBottom: 1520,
  },
  blur_background: {
    picture: { x: 0, y: 656, w: 1080, h: 608 },
    background: 'blur',
    topicCard: TOPIC_CARD,
    titleBar: null,
    subtitle: { centerX: 540, minX: 90, maxX: 990, ...SUB },
    infoCard: { minX: 60, maxRight: 900, minY: 300, maxBottom: 1340 },
    safeBottom: 1520,
  },
  top_title_bar: {
    picture: { x: 0, y: 300, w: 1080, h: 1620 },
    background: 'solid',
    topicCard: null,
    titleBar: { h: 300, fontSize: 76 },
    subtitle: { centerX: 540, minX: 90, maxX: 990, ...SUB },
    infoCard: { minX: 60, maxRight: 900, minY: 340, maxBottom: 1340 },
    safeBottom: 1520,
  },
};
