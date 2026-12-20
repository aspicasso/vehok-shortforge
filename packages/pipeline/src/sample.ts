/**
 * ดึง Blueprint ตัวอย่างจากม็อกอัป (ข้อมูลเดียวกับที่หน้าจอขั้นที่ 6 แสดง) เพื่อทดสอบตัวเรนเดอร์
 * ไฟล์นี้ใช้กับคำสั่ง demo เท่านั้น แอปจริงจะได้ Blueprint จาก Vehok Cloud
 */
import type { Blueprint, Layout } from '@vehok/blueprint';
import { buildBlueprint } from '../../../apps/desktop-ui/src/lib/blueprint';
import { PLAINSIGHT_BRAND, SAMPLE_PROJECT, SAMPLE_SHOTS, SAMPLE_STORIES } from '../../../apps/desktop-ui/src/data/sample';

export const SAMPLE_SOURCE_MS = SAMPLE_PROJECT.durationMs;

export function sampleBlueprint(storyIndex = 1, layout: Layout = 'plainsight_v3_3', font = 'Sarabun'): Blueprint {
  const story = SAMPLE_STORIES.find((s) => s.index === storyIndex) ?? SAMPLE_STORIES[0];
  return buildBlueprint({
    story,
    shots: new Map(SAMPLE_SHOTS.map((s) => [s.id, s])),
    template: 'documentary',
    audioMode: 'ai_rewrite_tts',
    voiceId: 'th_male_warm',
    styling: { layout, brandColor: PLAINSIGHT_BRAND, font, ccEnabled: true },
    fps: 30,
    watermark: false,
    source: { kind: 'local_file', uri: 'demo/source.mp4', rightsConfirmed: true },
  });
}
