/**
 * Vehok ShortForge — Edit Blueprint
 *
 * คำสั่งตัดต่อ 1 คลิปสั้น (Cloud → Desktop) ที่ตัวเรนเดอร์ในเครื่อง (FFmpeg + ASS) จะนำไปใช้
 * ต่อยอดจาก PRD หัวข้อ 5 โดยเพิ่ม:
 *  - schema_version
 *  - เวลาแบบรายคำ (per-word timings) สำหรับซับคาราโอเกะ
 *  - กรอบครอปของแต่ละช็อต (crop box)
 *  - การ์ดข้อมูล (info cards)
 *  - ช่วงค้างท้าย (end hold)
 *  - styling แยกออกจาก timeline อย่างเด็ดขาด (timeline ไม่มีข้อมูลสี/ฟอนต์/เลย์เอาต์)
 *
 * หน่วยเวลา: เวลาบนคลิปผลลัพธ์ใช้มิลลิวินาที (จำนวนเต็ม) ส่วนเวลาในวิดีโอต้นฉบับ
 * ใช้ timecode "HH:MM:SS.mmm" ตามแบบของ PRD
 */
import { z } from 'zod';

export const BLUEPRINT_SCHEMA_VERSION = '1.0.0' as const;
export const CANVAS_WIDTH = 1080;
export const CANVAS_HEIGHT = 1920;
/** เสียงพากย์ยาวได้ไม่เกิน 57 วินาที */
export const MAX_VOICE_MS = 57_000;
/** ค้างภาพท้ายคลิป 2 วินาที */
export const END_HOLD_MS = 2_000;
/** คลิปทั้งหมดต้องไม่เกิน 59 วินาที */
export const MAX_TOTAL_MS = 59_000;

const Ms = z.number().int().nonnegative();
const Timecode = z.string().regex(/^\d{2}:[0-5]\d:[0-5]\d\.\d{3}$/, 'ต้องเป็น HH:MM:SS.mmm');
const HexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'ต้องเป็นสี #RRGGBB');

export const TemplateSchema = z.enum(['viral_hook', 'documentary', 'knowledge_listicle']);
export const AudioModeSchema = z.enum(['ai_rewrite_tts', 'original_recut']);
export const LayoutSchema = z.enum(['plainsight_v3_3', 'full_crop', 'blur_background', 'top_title_bar']);
export const ShotMotionSchema = z.enum(['static', 'pan_left_to_right', 'pan_right_to_left', 'zoom_in', 'zoom_out']);

/** กล่องบนแคนวาส 1080x1920 หน่วยพิกเซล */
export const PixelBoxSchema = z.object({
  x: z.number().int().min(0).max(CANVAS_WIDTH),
  y: z.number().int().min(0).max(CANVAS_HEIGHT),
  width: z.number().int().positive().max(CANVAS_WIDTH),
  height: z.number().int().positive().max(CANVAS_HEIGHT),
});

/** กรอบครอปบนเฟรมต้นฉบับ เป็นสัดส่วน 0..1 (ไม่ขึ้นกับความละเอียดของไฟล์ต้นฉบับ) */
export const CropBoxSchema = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().positive().max(1),
    height: z.number().positive().max(1),
  })
  .refine((b) => b.x + b.width <= 1.0001 && b.y + b.height <= 1.0001, 'กรอบครอปล้นเฟรมต้นฉบับ');

/** คำ 1 คำของซับ พร้อมเวลาเริ่ม/จบ (ไม่ตัดกลางพยัญชนะ-สระ-วรรณยุกต์) */
export const WordTimingSchema = z
  .object({ text: z.string().min(1), start_ms: Ms, end_ms: Ms })
  .refine((w) => w.end_ms > w.start_ms, 'คำต้องมีความยาวมากกว่า 0');

/** ซับ 1 บรรทัด (เลย์เอาต์ Plainsight แสดงครั้งละ 1 บรรทัดเท่านั้น) */
export const SubtitleLineSchema = z.object({
  start_ms: Ms,
  end_ms: Ms,
  words: z.array(WordTimingSchema).min(1),
});

/** ช็อตจากวิดีโอต้นฉบับที่ใช้ในช่วงนี้ */
export const ShotRefSchema = z.object({
  shot_id: z.string().min(1),
  source_start: Timecode,
  source_end: Timecode,
  out_start_ms: Ms,
  out_end_ms: Ms,
  crop: CropBoxSchema,
  motion: ShotMotionSchema,
  /**
   * crop (ค่าเริ่มต้น) = ตัดให้เต็มกรอบภาพ · contain = เห็นทั้งเฟรม (หลังครอป) วางบนภาพเดียวกันที่เบลอ
   * ใช้กับกราฟ กราฟิก ตาราง ที่ตัดขอบแล้วข้อมูลหาย
   */
  fit: z.enum(['crop', 'contain']).optional(),
});

/** 1 ช่วงของ timeline = 1 ย่อหน้าของบท */
export const TimelineSegmentSchema = z.object({
  order: z.number().int().positive(),
  paragraph_id: z.string().min(1),
  start_ms: Ms,
  end_ms: Ms,
  text: z.string().min(1),
  shots: z.array(ShotRefSchema).min(1),
  subtitle_lines: z.array(SubtitleLineSchema).min(1),
});

export const InfoCardSchema = z.object({
  id: z.string().min(1),
  start_ms: Ms,
  end_ms: Ms,
  heading: z.string().optional(),
  body: z.string().min(1),
  /** มุมซ้ายบนของการ์ดบนแคนวาส (Plainsight: ชิดซ้ายที่ x=60 ทับภาพกลาง) */
  anchor: z.object({ x: z.number().int().min(0).max(CANVAS_WIDTH), y: z.number().int().min(0).max(CANVAS_HEIGHT) }),
});

/**
 * Styling — แยกจาก timeline ทั้งหมด เปลี่ยนสไตล์ได้โดยไม่ต้องสร้าง timeline ใหม่
 * ตำแหน่งละเอียดของแต่ละองค์ประกอบถูกกำหนดโดย preset ของ `layout` ในตัวเรนเดอร์
 */
export const StylingSchema = z.object({
  layout: LayoutSchema,
  primary_color: HexColor,
  font_family: z.string().min(1),
  /** ภาพพื้นหลังคงที่ทั้งเฟรม (ใช้กับ plainsight_v3_3) */
  background_image: z.string().nullable(),
  logo: z.object({ src: z.string().min(1), box: PixelBoxSchema }).nullable(),
  topic_card: z.object({ enabled: z.boolean(), text: z.string() }),
  cc: z.object({
    enabled: z.boolean(),
    style: z.enum(['word_highlight', 'static']),
    base_color: HexColor,
    highlight_color: HexColor,
    outline_color: HexColor,
    max_lines: z.literal(1),
    baseline_y: z.number().int().min(0).max(CANVAS_HEIGHT),
  }),
  watermark: z.object({ enabled: z.boolean(), text: z.string() }),
});

export const BlueprintSchema = z
  .object({
    schema_version: z.literal(BLUEPRINT_SCHEMA_VERSION),
    project_id: z.string().min(1),
    clip_id: z.string().min(1),
    clip_index: z.number().int().positive(),
    title: z.string().min(1),
    template: TemplateSchema,
    audio_mode: AudioModeSchema,
    aspect_ratio: z.literal('9:16'),
    output: z.object({
      width: z.literal(CANVAS_WIDTH),
      height: z.literal(CANVAS_HEIGHT),
      fps: z.union([z.literal(30), z.literal(60)]),
    }),
    source: z.object({
      kind: z.enum(['local_file', 'youtube']),
      uri: z.string().min(1),
      duration_ms: Ms,
      rights_confirmed: z.boolean(),
    }),
    audio: z.object({
      /** Mode B ต้องปิดเสียงต้นฉบับเสมอ */
      mute_original: z.boolean(),
      tts: z.object({ provider: z.string().min(1), voice_id: z.string().min(1), language: z.string().min(2) }).nullable(),
      voice_duration_ms: Ms.max(MAX_VOICE_MS, 'เสียงพากย์ต้องไม่เกิน 57 วินาที'),
    }),
    end_hold: z.object({
      duration_ms: Ms,
      mode: z.enum(['freeze_last_frame']),
    }),
    /** ความยาวคลิปทั้งหมด = voice_duration_ms + end_hold.duration_ms */
    duration_ms: Ms.max(MAX_TOTAL_MS, 'คลิปต้องไม่เกิน 59 วินาที'),
    styling: StylingSchema,
    timeline: z.array(TimelineSegmentSchema).min(1),
    info_cards: z.array(InfoCardSchema),
  })
  .superRefine((bp, ctx) => {
    const issue = (message: string, path: (string | number)[]) => ctx.addIssue({ code: 'custom', message, path });
    const voice = bp.audio.voice_duration_ms;

    if (bp.duration_ms !== voice + bp.end_hold.duration_ms) {
      issue('duration_ms ต้องเท่ากับ voice_duration_ms + end_hold.duration_ms', ['duration_ms']);
    }
    if (bp.audio_mode === 'ai_rewrite_tts') {
      if (!bp.audio.tts) issue('Mode B ต้องระบุ tts', ['audio', 'tts']);
      if (!bp.audio.mute_original) issue('Mode B ต้องปิดเสียงต้นฉบับ', ['audio', 'mute_original']);
    }

    let cursor = 0;
    bp.timeline.forEach((seg, i) => {
      const p = ['timeline', i];
      if (seg.order !== i + 1) issue('order ต้องเรียง 1..n', [...p, 'order']);
      if (seg.end_ms <= seg.start_ms) issue('ช่วงต้องยาวมากกว่า 0', [...p, 'end_ms']);
      if (seg.start_ms < cursor) issue('ช่วงใน timeline ซ้อนทับกัน', [...p, 'start_ms']);
      if (seg.end_ms > voice) issue('ช่วงเกินความยาวเสียงพากย์', [...p, 'end_ms']);
      cursor = seg.end_ms;

      let shotCursor = seg.start_ms;
      seg.shots.forEach((shot, j) => {
        const sp = [...p, 'shots', j];
        if (shot.out_start_ms < shotCursor || shot.out_end_ms <= shot.out_start_ms || shot.out_end_ms > seg.end_ms) {
          issue('ช็อตต้องอยู่ในช่วงของตัวเองและไม่ซ้อนกัน', sp);
        }
        if (timecodeToMs(shot.source_end) <= timecodeToMs(shot.source_start)) {
          issue('source_end ต้องมากกว่า source_start', [...sp, 'source_end']);
        }
        shotCursor = shot.out_end_ms;
      });

      let wordCursor = seg.start_ms;
      seg.subtitle_lines.forEach((line, j) => {
        const lp = [...p, 'subtitle_lines', j];
        if (line.start_ms < seg.start_ms || line.end_ms > seg.end_ms) issue('บรรทัดซับอยู่นอกช่วง', lp);
        line.words.forEach((w, k) => {
          if (w.start_ms < wordCursor || w.start_ms < line.start_ms || w.end_ms > line.end_ms) {
            issue('เวลาของคำต้องเรียงต่อกันและอยู่ในบรรทัด', [...lp, 'words', k]);
          }
          wordCursor = w.end_ms;
        });
      });
    });

    bp.info_cards.forEach((card, i) => {
      if (card.end_ms <= card.start_ms || card.end_ms > voice) {
        issue('การ์ดข้อมูลต้องอยู่ในช่วงเสียงพากย์', ['info_cards', i]);
      }
    });
  });

export type Template = z.infer<typeof TemplateSchema>;
export type AudioMode = z.infer<typeof AudioModeSchema>;
export type Layout = z.infer<typeof LayoutSchema>;
export type ShotMotion = z.infer<typeof ShotMotionSchema>;
export type PixelBox = z.infer<typeof PixelBoxSchema>;
export type CropBox = z.infer<typeof CropBoxSchema>;
export type WordTiming = z.infer<typeof WordTimingSchema>;
export type SubtitleLine = z.infer<typeof SubtitleLineSchema>;
export type ShotRef = z.infer<typeof ShotRefSchema>;
export type TimelineSegment = z.infer<typeof TimelineSegmentSchema>;
export type InfoCard = z.infer<typeof InfoCardSchema>;
export type Styling = z.infer<typeof StylingSchema>;
export type Blueprint = z.infer<typeof BlueprintSchema>;

export interface BlueprintValidation {
  ok: boolean;
  /** ข้อความผิดพลาดในรูป "path: message" */
  errors: string[];
}

export function validateBlueprint(data: unknown): BlueprintValidation {
  const result = BlueprintSchema.safeParse(data);
  if (result.success) return { ok: true, errors: [] };
  return {
    ok: false,
    errors: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  };
}

export function msToTimecode(ms: number): string {
  const t = Math.max(0, Math.round(ms));
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${pad(Math.floor(t / 3_600_000))}:${pad(Math.floor(t / 60_000) % 60)}:${pad(Math.floor(t / 1000) % 60)}.${pad(t % 1000, 3)}`;
}

export function timecodeToMs(tc: string): number {
  const m = /^(\d{2}):(\d{2}):(\d{2})\.(\d{3})$/.exec(tc);
  if (!m) return NaN;
  return Number(m[1]) * 3_600_000 + Number(m[2]) * 60_000 + Number(m[3]) * 1000 + Number(m[4]);
}
