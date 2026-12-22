/**
 * ขั้นที่ 5 (ห้องตัดต่อ Shorts อัตโนมัติ): บล็อกส่งต่อ + เสียงพากย์ + index ของคลิปไฟนอล → Blueprint
 *
 * 1) จับจุดหายใจในเสียงจริง → เวลาย่อหน้า/รายคำ (ซับคาราโอเกะ)
 * 2) แต่ละย่อหน้า: ช่วงเวลาใน [ภาพ] → ช็อตใน index ที่อยู่ในช่วงนั้น แบ่งเวลาตามความยาวช็อต
 *    ภาพในช่วงไม่พอ → เติมด้วยช็อตที่ติดกันก่อน/หลังช่วงนั้น (ไม่ซ้ำกับย่อหน้าอื่น) แทนการค้างเฟรม
 * 3) การ์ด: คำบนจอ (ย่อหน้า 1) · เครดิตภาพ · คำถามปิดบนจอ (ย่อหน้าสุดท้าย)
 */
import { msToTimecode, validateBlueprint, type Blueprint, type InfoCard, type ShotRef } from '@vehok/blueprint';
import { alignVoice } from './align.ts';
import { measureText, type ResolvedFont } from './fonts.ts';
import type { Handoff } from './handoff.ts';
import type { MediaIndex } from './indexer.ts';
import { LAYOUTS } from './layout.ts';

export interface ShortBuildInput {
  handoff: Handoff;
  voiceFile: string;
  voiceMs: number;
  index: MediaIndex;
  sourceFile: string;
  subtitleFont: ResolvedFont;
  /** ข้อความการ์ดหัวข้อ (ไม่ใส่ = ใช้ชื่อตอนสั้นจาก ปก-การ์ด) */
  topic?: string | null;
  projectId: string;
  fps?: number;
  holdMs?: number;
  /** ส่วนที่แสดงบนคลิป (ไม่ใส่ = แสดงทั้งหมด) */
  show?: Partial<ShowOptions>;
}

export interface ShowOptions {
  /** ซับคาราโอเกะแถบล่าง */
  subtitles: boolean;
  /** การ์ดหัวข้อมุมบน */
  topicCard: boolean;
  /** การ์ดบนภาพ: คำบนจอ เครดิตภาพ คำถามปิด */
  cards: boolean;
  logo: boolean;
}

export interface ShortBuildResult {
  blueprint: Blueprint;
  matched: boolean;
  warnings: string[];
  /** จำนวนช็อตที่เติมจากนอกช่วงของบท */
  filled: number;
}

const MIN_PIECE = 400;
/** คำใน [ภาพ] ที่บอกว่าเป็นกราฟิก → เห็นทั้งเฟรมบนพื้นเบลอ ไม่ตัดขอบ */
const GRAPHIC = /กราฟ|แผนภาพ|ตาราง|สมการ|กล้องความร้อน|ภาพหน้าจอ|แคป/;

interface Piece {
  start: number;
  end: number;
  id: string;
}

export async function buildShortBlueprint(input: ShortBuildInput): Promise<ShortBuildResult> {
  const { handoff: h, index } = input;
  const fps = input.fps ?? 30;
  const hold = input.holdMs ?? 2000;
  const warnings = [...h.warnings];
  const preset = LAYOUTS.plainsight_v3_3;
  const maxWidth = preset.subtitle.maxX - preset.subtitle.minX - preset.subtitle.outline * 2;
  const aligned = await alignVoice(
    input.voiceFile,
    h.subtitles,
    (s) => measureText(input.subtitleFont.file, s, preset.subtitle.fontSize),
    maxWidth,
  );
  if (!aligned.matched) warnings.push('จุดหายใจในเสียงไม่ตรงกับจำนวนย่อหน้า บางรอยต่อใช้ตำแหน่งประมาณ');

  const shots = index.shots;
  const inRange = (r: { start_ms: number; end_ms: number }): Piece[] =>
    shots
      .filter((s) => s.end_ms > r.start_ms && s.start_ms < r.end_ms)
      .map((s) => ({ start: Math.max(s.start_ms, r.start_ms), end: Math.min(s.end_ms, r.end_ms), id: s.id }))
      .filter((p) => p.end - p.start >= MIN_PIECE);

  // ช็อตที่บทอ้างในทุกย่อหน้า: ห้ามหยิบไปเติมให้ย่อหน้าอื่น (ภาพจะซ้ำ)
  const reserved = new Set<string>();
  const perParagraph = h.visuals.map((v) => v.ranges.flatMap(inRange));
  perParagraph.flat().forEach((p) => reserved.add(p.id));

  let filled = 0;
  const timeline: Blueprint['timeline'] = aligned.paragraphs.map((p, i) => {
    const cue = h.visuals.find((v) => v.paragraph === i + 1);
    if (!cue || cue.ranges.length === 0) throw new Error(`${h.id} ย่อหน้า ${i + 1} ไม่มีช่วงภาพใน [ภาพ]`);
    const pieces = [...(perParagraph[h.visuals.indexOf(cue)] ?? [])];
    if (pieces.length === 0) throw new Error(`${h.id} ย่อหน้า ${i + 1}: ช่วงภาพ ${cue.ranges.map((r) => msToTimecode(r.start_ms)).join(', ')} อยู่นอกคลิปไฟนอล`);
    const segMs = p.end_ms - p.start_ms;
    let total = pieces.reduce((a, x) => a + (x.end - x.start), 0);

    if (total < segMs) {
      // เติมด้วยช็อตที่ติดกัน: หลังช่วงสุดท้ายก่อน แล้วก่อนช่วงแรก สลับกันจนพอ
      const first = shots.findIndex((s) => s.id === pieces[0].id);
      const last = shots.findIndex((s) => s.id === pieces[pieces.length - 1].id);
      let after = last + 1;
      let before = first - 1;
      for (let k = 0; total < segMs && k < 12; k++) {
        const useAfter = k % 2 === 0 ? after < shots.length : before < 0;
        const idx = useAfter ? after++ : before--;
        const s = shots[idx];
        if (!s || reserved.has(s.id) || s.end_ms - s.start_ms < MIN_PIECE) continue;
        reserved.add(s.id);
        const piece = { start: s.start_ms, end: s.end_ms, id: s.id };
        if (useAfter) pieces.push(piece);
        else pieces.unshift(piece);
        total += piece.end - piece.start;
        filled++;
      }
      if (total < segMs) warnings.push(`${h.id} ย่อหน้า ${i + 1}: ภาพไม่พอ ${((segMs - total) / 1000).toFixed(1)} วิ จะค้างเฟรมสุดท้าย`);
    }

    // ภาพพอ: ทุกชิ้นได้เวลาตามสัดส่วนความยาว (เล่นความเร็วจริงจากต้นชิ้น)
    const scale = total >= segMs ? segMs / total : 1;
    const fit = GRAPHIC.test(cue.note) ? ('contain' as const) : ('crop' as const);
    let t = p.start_ms;
    const refs: ShotRef[] = pieces.map((x, j) => {
      const outStart = Math.round(t);
      t += (x.end - x.start) * scale;
      const outEnd = j === pieces.length - 1 ? p.end_ms : Math.round(t);
      return {
        shot_id: x.id,
        source_start: msToTimecode(x.start),
        source_end: msToTimecode(Math.min(x.end, x.start + (outEnd - outStart))),
        out_start_ms: outStart,
        out_end_ms: outEnd,
        crop: fit === 'contain' ? { x: 0, y: 0, width: 1, height: 1 } : { x: 0.21875, y: 0, width: 0.5625, height: 1 },
        motion: 'static',
        fit,
      };
    });
    return { order: i + 1, paragraph_id: `p${i + 1}`, start_ms: p.start_ms, end_ms: p.end_ms, text: h.subtitles[i], shots: refs, subtitle_lines: p.lines };
  });

  const show: ShowOptions = { subtitles: true, topicCard: true, cards: true, logo: true, ...input.show };
  const cards: InfoCard[] = [];
  const lastSeg = timeline[timeline.length - 1];
  if (show.cards && h.onScreenText) cards.push({ id: 'on_screen', start_ms: 0, end_ms: timeline[0].end_ms, body: h.onScreenText, anchor: { x: 60, y: 340 } });
  for (const v of h.visuals) {
    const seg = timeline[v.paragraph - 1];
    if (show.cards && v.credit && seg) cards.push({ id: `credit_p${v.paragraph}`, start_ms: seg.start_ms, end_ms: seg.end_ms, body: `ภาพ: ${v.credit}`, anchor: { x: 60, y: 1250 } });
  }
  if (show.cards && h.closingQuestion) cards.push({ id: 'closing_q', start_ms: lastSeg.start_ms, end_ms: input.voiceMs, body: h.closingQuestion, anchor: { x: 60, y: 340 } });

  const topic = input.topic?.trim() || h.coverCard?.split('|').pop()?.trim() || h.id;
  const bp = {
    schema_version: '1.0.0',
    project_id: input.projectId,
    clip_id: h.id,
    clip_index: Number(/-S(\d+)/.exec(h.id)?.[1] ?? 1),
    title: h.subtitles[0],
    template: 'documentary',
    audio_mode: 'ai_rewrite_tts',
    aspect_ratio: '9:16',
    output: { width: 1080, height: 1920, fps },
    source: { kind: 'local_file', uri: input.sourceFile, duration_ms: index.media.durationMs, rights_confirmed: true },
    audio: { mute_original: true, tts: { provider: 'user_supplied', voice_id: h.voiceFile ?? h.id, language: 'th-TH' }, voice_duration_ms: input.voiceMs },
    end_hold: { duration_ms: hold, mode: 'freeze_last_frame' },
    duration_ms: input.voiceMs + hold,
    styling: {
      layout: 'plainsight_v3_3',
      primary_color: '#FFD400',
      font_family: input.subtitleFont.family,
      background_image: 'background',
      logo: show.logo ? { src: 'logo', box: { x: 846, y: 55, width: 200, height: 200 } } : null,
      topic_card: { enabled: show.topicCard, text: topic },
      cc: { enabled: show.subtitles, style: 'word_highlight', base_color: '#FFFFFF', highlight_color: '#FFD400', outline_color: '#000000', max_lines: 1, baseline_y: 1500 },
      watermark: { enabled: false, text: 'vehok.com' },
    },
    timeline,
    info_cards: cards,
  } as unknown as Blueprint;

  const v = validateBlueprint(bp);
  if (!v.ok) throw new Error(`Blueprint ของ ${h.id} ไม่ผ่าน:\n${v.errors.join('\n')}`);
  return { blueprint: bp, matched: aligned.matched, warnings, filled };
}
