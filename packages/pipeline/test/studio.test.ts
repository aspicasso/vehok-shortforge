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

describe('แต่งบทสองจังหวะ', () => {
  it('อ่านรายการเรื่องจาก JSON แม้มีข้อความหรือ ``` ครอบ', async () => {
    const { parseIdeas } = await import('../src/writer.ts');
    const r = parseIdeas('ได้เลย\n```json\n{"topic":"รถย้อนยุคจีน","ideas":[{"title":"ทำไมหน้าเหมือน Corvette","type":"สาระ","summary":"ลิขสิทธิ์ดีไซน์หมดอายุ"},{"title":""}]}\n```');
    expect(r.topic).toBe('รถย้อนยุคจีน');
    expect(r.ideas).toEqual([{ title: 'ทำไมหน้าเหมือน Corvette', type: 'สาระ', summary: 'ลิขสิทธิ์ดีไซน์หมดอายุ' }]);
    expect(() => parseIdeas('ขอโทษ ทำไม่ได้')).toThrow();
  });

  it('รหัสตอนมีขีดได้ (PS-00036) และเรียงเลข S ต่อ', () => {
    const { shorts } = splitBlocks(block('PS036-S1', 'สาระ'), 'PS-00036', 3);
    expect(shorts[0].name).toBe('PS-00036-S3_สาระ');
    expect(shorts[0].handoff.id).toBe('PS-00036-S3');
  });
});

describe('สแกนโฟลเดอร์ตอนแบบไม่บังคับชื่อไฟล์', () => {
  it('นับวิดีโอ ข้อความ ซับ จากรากและโฟลเดอร์ย่อย และไม่นับของ ShortForge', async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { scanEpisode, writeMeta } = await import('../src/episode.ts');
    const dir = join(mkdtempSync(join(tmpdir(), 'sf-')), 'PS-00036 รถย้อนยุคจีน');
    mkdirSync(join(dir, 'Long'), { recursive: true });
    mkdirSync(join(dir, 'ShortForge', 'script'), { recursive: true });
    writeFileSync(join(dir, 'a.mp4'), 'x');
    writeFileSync(join(dir, 'final.mp4'), 'xxxxxxxx');
    writeFileSync(join(dir, 'Editor-PS036.md'), '# cue');
    writeFileSync(join(dir, 'Long', 'transcript.txt'), 'hello');
    writeFileSync(join(dir, 'Long', 'subs.srt'), '1');
    writeFileSync(join(dir, 'ShortForge', 'script', 'PS-00036-S2_สาระ.txt'), block('PS-00036-S2', 'สาระ'));
    const ep = await scanEpisode(dir);
    expect(ep.code).toBe('PS-00036');
    expect(ep.finalVideo?.endsWith('final.mp4')).toBe(true);
    expect(ep.sources.videos).toHaveLength(2);
    expect(ep.sources.texts.map((t) => t.role).sort()).toEqual(['editor', 'transcript']);
    expect(ep.sources.subs).toHaveLength(1);
    expect(ep.scripts.map((s) => s.id)).toEqual(['PS-00036-S2']);
    expect(ep.nextS).toBe(3);
    expect(ep.missing).toEqual([]);
    await writeMeta(dir, { topic: 'รถย้อนยุค', topicSource: 'user' });
    expect((await scanEpisode(dir)).topic).toBe('รถย้อนยุค');
  });
});
