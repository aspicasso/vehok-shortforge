import { describe, expect, it } from 'vitest';
import { MAX_TOTAL_MS, MAX_VOICE_MS, validateBlueprint } from '@vehok/blueprint';
import { AUDIO_MODES, LAYOUTS, SAMPLE_SHOTS, SAMPLE_STORIES, VOICES } from '../data/sample';
import { buildBlueprint } from './blueprint';
import { isBrokenCluster, segmentThaiWords } from './thai';

const shots = new Map(SAMPLE_SHOTS.map((s) => [s.id, s]));

describe('ข้อมูลตัวอย่าง → Blueprint', () => {
  it('ทุกเรื่อง ทุกเลย์เอาต์ ทุกโหมดเสียง ผ่าน schema', () => {
    for (const story of SAMPLE_STORIES) {
      for (const layout of LAYOUTS) {
        for (const audioMode of AUDIO_MODES) {
          const bp = buildBlueprint({
            story,
            shots,
            template: 'viral_hook',
            audioMode,
            voiceId: VOICES[0].id,
            styling: { layout, brandColor: '#FFD400', font: 'Sarabun', ccEnabled: true },
            fps: 30,
            watermark: false,
            source: { kind: 'local_file', uri: 'sample.mp4', rightsConfirmed: true },
          });
          const v = validateBlueprint(bp);
          expect(v.errors, `${story.id} ${layout} ${audioMode}`).toEqual([]);
          expect(bp.audio.voice_duration_ms).toBeLessThanOrEqual(MAX_VOICE_MS);
          expect(bp.duration_ms).toBeLessThanOrEqual(MAX_TOTAL_MS);
          expect(bp.timeline).toHaveLength(story.paragraphs.length);
        }
      }
    }
  });

  it('ช็อตของแต่ละเรื่องไม่ซ้ำกันข้ามเรื่อง', () => {
    const all = SAMPLE_STORIES.flatMap((s) => s.paragraphs.flatMap((p) => p.shotIds));
    expect(new Set(all).size).toBe(all.length);
  });

  it('schema จับคลิปที่ยาวเกิน 59 วินาทีได้', () => {
    const story = { ...SAMPLE_STORIES[0], paragraphs: [...SAMPLE_STORIES[0].paragraphs, ...SAMPLE_STORIES[1].paragraphs, ...SAMPLE_STORIES[2].paragraphs] }
      .paragraphs.map((p, i) => ({ ...p, id: `p${i + 1}` }));
    const bp = buildBlueprint({
      story: { ...SAMPLE_STORIES[0], paragraphs: story },
      shots,
      template: 'documentary',
      audioMode: 'ai_rewrite_tts',
      voiceId: VOICES[0].id,
      styling: { layout: 'plainsight_v3_3', brandColor: '#FFD400', font: 'Sarabun', ccEnabled: true },
      fps: 30,
      watermark: true,
      source: { kind: 'youtube', uri: 'https://example.invalid/watch', rightsConfirmed: true },
    });
    expect(validateBlueprint(bp).ok).toBe(false);
  });
});

describe('ตัดคำไทย', () => {
  it('ต่อกลับได้ข้อความเดิมและไม่ตัดพยัญชนะออกจากสระ/วรรณยุกต์', () => {
    for (const story of SAMPLE_STORIES) {
      for (const p of story.paragraphs) {
        const words = segmentThaiWords(p.text);
        expect(words.join('')).toBe(p.text);
        for (const w of words) expect(isBrokenCluster(w), `"${w}"`).toBe(false);
      }
    }
  });

  it('สระ/วรรณยุกต์ที่หลุดมาจะถูกรวมกลับเข้าคำก่อนหน้า', () => {
    const words = segmentThaiWords('น้ำแข็ง เล็กๆ ที่นี่');
    expect(words.join('')).toBe('น้ำแข็ง เล็กๆ ที่นี่');
    for (const w of words) expect(isBrokenCluster(w)).toBe(false);
  });
});
