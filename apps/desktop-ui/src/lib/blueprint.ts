/**
 * ประกอบ Edit Blueprint จากสถานะของม็อกอัป (เรื่อง + การตั้งค่า + สไตล์)
 * ในแอปจริงส่วน timeline จะมาจาก Vehok Cloud ส่วน styling มาจากหน้าจอขั้นที่ 5
 */
import {
  BLUEPRINT_SCHEMA_VERSION,
  END_HOLD_MS,
  msToTimecode,
  validateBlueprint,
  type AudioMode,
  type Blueprint,
  type BlueprintValidation,
  type CropBox,
  type Layout,
  type Template,
} from '@vehok/blueprint';
import { SAMPLE_PROJECT, VOICES, type Shot, type Story } from '../data/sample';
import { timeParagraphs } from './timing';

export interface StylingState {
  layout: Layout;
  brandColor: string;
  font: string;
  ccEnabled: boolean;
}

export interface BuildInput {
  story: Story;
  shots: Map<string, Shot>;
  template: Template;
  audioMode: AudioMode;
  voiceId: string;
  styling: StylingState;
  fps: 30 | 60;
  watermark: boolean;
  source: { kind: 'local_file' | 'youtube'; uri: string; rightsConfirmed: boolean };
}

/** ค่าตำแหน่งของเลย์เอาต์ Plainsight V.3.3 บนเฟรม 1080x1920 */
export const PLAINSIGHT = {
  topicCard: { x: 60, y: 120, height: 100, maxRight: 800, barWidth: 8 },
  logo: { x: 846, y: 55, width: 199, height: 198 },
  picture: { x: 0, y: 300, width: 1080, height: 1080 },
  subtitleBaselineY: 1500,
  infoCard: { x: 60, y: 1110 },
  safeBottomY: 1520,
} as const;

const SUBTITLE_BASELINE: Record<Layout, number> = {
  plainsight_v3_3: PLAINSIGHT.subtitleBaselineY,
  full_crop: 1500,
  blur_background: 1440,
  top_title_bar: 1560,
};

const SOURCE_ASPECT = 16 / 9;
/** สัดส่วนของกรอบภาพในแต่ละเลย์เอาต์ (กว้าง/สูง) */
const PICTURE_ASPECT: Record<Layout, number> = {
  plainsight_v3_3: 1,
  full_crop: 9 / 16,
  blur_background: 16 / 9,
  top_title_bar: 1080 / 1620,
};

function cropFor(layout: Layout, focusX: number): CropBox {
  const width = Math.min(1, PICTURE_ASPECT[layout] / SOURCE_ASPECT);
  const x = Math.min(1 - width, Math.max(0, focusX - width / 2));
  const r = (n: number) => Math.round(n * 10_000) / 10_000;
  return { x: r(x), y: 0, width: r(width), height: 1 };
}

export function buildBlueprint(input: BuildInput): Blueprint {
  const { story, shots, styling } = input;
  const { paragraphs, voiceMs } = timeParagraphs(story.paragraphs.map((p) => p.text));
  const voice = VOICES.find((v) => v.id === input.voiceId) ?? VOICES[0];
  const isRewrite = input.audioMode === 'ai_rewrite_tts';

  const timeline: Blueprint['timeline'] = [];
  const infoCards: Blueprint['info_cards'] = [];

  paragraphs.forEach((timed, i) => {
    const para = story.paragraphs[timed.index];
    const segShots = para.shotIds.map((id) => shots.get(id)).filter((s): s is Shot => Boolean(s));
    const span = timed.end_ms - timed.start_ms;
    const each = Math.floor(span / Math.max(1, segShots.length));

    timeline.push({
      order: i + 1,
      paragraph_id: para.id,
      start_ms: timed.start_ms,
      end_ms: timed.end_ms,
      text: para.text.trim(),
      shots: segShots.map((shot, j) => {
        const outStart = timed.start_ms + j * each;
        const outEnd = j === segShots.length - 1 ? timed.end_ms : outStart + each;
        const need = outEnd - outStart;
        return {
          shot_id: shot.id,
          source_start: msToTimecode(shot.startMs),
          source_end: msToTimecode(Math.min(shot.endMs, shot.startMs + need)),
          out_start_ms: outStart,
          out_end_ms: outEnd,
          crop: cropFor(styling.layout, shot.focusX),
          motion: (['zoom_in', 'pan_left_to_right', 'static', 'zoom_out'] as const)[(shot.number + j) % 4],
        };
      }),
      subtitle_lines: timed.lines,
    });

    if (para.card && span > 1500) {
      infoCards.push({
        id: `${story.id}_${para.id}_card`,
        start_ms: timed.start_ms + 500,
        end_ms: timed.end_ms - 200,
        heading: para.card.heading,
        body: para.card.body,
        anchor: { x: PLAINSIGHT.infoCard.x, y: styling.layout === 'blur_background' ? 1020 : PLAINSIGHT.infoCard.y },
      });
    }
  });

  return {
    schema_version: BLUEPRINT_SCHEMA_VERSION,
    project_id: SAMPLE_PROJECT.id,
    clip_id: story.id,
    clip_index: story.index,
    title: story.title,
    template: input.template,
    audio_mode: input.audioMode,
    aspect_ratio: '9:16',
    output: { width: 1080, height: 1920, fps: input.fps },
    source: {
      kind: input.source.kind,
      uri: input.source.uri,
      duration_ms: SAMPLE_PROJECT.durationMs,
      rights_confirmed: input.source.rightsConfirmed,
    },
    audio: {
      mute_original: isRewrite,
      tts: isRewrite ? { provider: voice.provider, voice_id: voice.id, language: 'th-TH' } : null,
      voice_duration_ms: voiceMs,
    },
    end_hold: { duration_ms: END_HOLD_MS, mode: 'freeze_last_frame' },
    duration_ms: voiceMs + END_HOLD_MS,
    styling: {
      layout: styling.layout,
      primary_color: styling.brandColor,
      font_family: styling.font,
      background_image: styling.layout === 'plainsight_v3_3' ? 'assets/plainsight/background_v3_3.png' : null,
      logo:
        styling.layout === 'plainsight_v3_3'
          ? { src: 'assets/plainsight/logo.png', box: { ...PLAINSIGHT.logo } }
          : null,
      topic_card: { enabled: story.topic.trim().length > 0, text: story.topic.trim() },
      cc: {
        enabled: styling.ccEnabled,
        style: 'word_highlight',
        base_color: '#FFFFFF',
        highlight_color: styling.brandColor,
        outline_color: '#000000',
        max_lines: 1,
        baseline_y: SUBTITLE_BASELINE[styling.layout],
      },
      watermark: { enabled: input.watermark, text: 'vehok.com' },
    },
    timeline,
    info_cards: infoCards,
  };
}

export function buildAndValidate(input: BuildInput): { blueprint: Blueprint; validation: BlueprintValidation } {
  const blueprint = buildBlueprint(input);
  return { blueprint, validation: validateBlueprint(blueprint) };
}
