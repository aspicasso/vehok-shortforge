import { describe, expect, it } from 'vitest';
import { topicFromWriter } from '../src/episode.ts';
import { splitBlocks } from '../src/writer.ts';

const block = (id: string, type: string) => `=== ${id} ===
ประเภท: ${type}
ไฟล์เสียง: Short\\script\\${id}_${type}.wav
คำบนจอ: ร้อนแค่ไหน

ปก-การ์ด: Plainsight · PS035 | ไอโฟน 18 Pro ร้อนไหม

[บทพากย์]
ย่อหน้าแรก

ย่อหน้าสอง

[ซับ]
ย่อหน้าแรก

ย่อหน้าสอง

[ภาพ]
ย่อหน้า 1: PS-00035.mp4 #3 0:10.81–0:15.55 — มือถือร้อน · HOOK
ย่อหน้า 2: PS-00035.mp4 #4 0:15.55–0:20.00 — กราฟ · REVEAL

คำถามปิดบนจอ: มือถือคุณร้อนไหม
=== END ===`;

describe('episode', () => {
  it('การ์ดหัวข้อ = คำแรกใน ## Tags ของไฟล์ Writer', () => {
    const md = '# PS035\n\n## Tags\n\n```\nไอโฟน 18 Pro, iPhone 18 Pro ผลิตที่ไหน, A20\n```\n\n## Checklist\n- x';
    expect(topicFromWriter(md)).toBe('ไอโฟน 18 Pro');
    expect(topicFromWriter('# ไม่มี tags')).toBeNull();
  });
});

describe('writer', () => {
  it('แยกบล็อกส่งต่อ เรียงเลข S ต่อจากที่มี และชี้ไฟล์เสียงไปที่ ShortForge\\voice', () => {
    const text = `${block('PS035-S1', 'สาระ')}\n\n${block('PS035-S7', 'ดราม่า')}\n\nข้ามประเภทแนะนำการซื้อ เพราะข้อมูลราคาไม่พอ`;
    const { shorts, notes } = splitBlocks(text, 'PS035', 11);
    expect(shorts.map((s) => s.name)).toEqual(['PS035-S11_สาระ', 'PS035-S12_ดราม่า']);
    expect(shorts[1].text).toMatch(/^=== PS035-S12 ===/);
    expect(shorts[0].text).toContain('ไฟล์เสียง: ShortForge\\voice\\PS035-S11_สาระ.wav');
    expect(shorts[0].handoff.voice).toEqual(['ย่อหน้าแรก', 'ย่อหน้าสอง']);
    expect(shorts[0].handoff.visuals[1].ranges[0].start_ms).toBe(15550);
    expect(notes).toBe('ข้ามประเภทแนะนำการซื้อ เพราะข้อมูลราคาไม่พอ');
  });
});
