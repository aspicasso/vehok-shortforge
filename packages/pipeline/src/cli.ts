#!/usr/bin/env node
/**
 * shortforge — เครื่องมือบรรทัดคำสั่งของ Local Media Engine
 *
 *   npm run cli -- probe <วิดีโอ>
 *   npm run cli -- index <วิดีโอ> --out <โฟลเดอร์>
 *   npm run cli -- align <blueprint.json> --voice <เสียง> --out <blueprint ใหม่.json>
 *   npm run cli -- render <blueprint.json> --source <วิดีโอ> [--voice <เสียง>] [--background <ภาพ>] [--logo <png>]
 *                        [--fonts <โฟลเดอร์>] [--gpu] --out <ไฟล์.mp4>
 *   npm run demo [-- --layout plainsight_v3_3|full_crop|blur_background|top_title_bar] [--gpu]
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { LayoutSchema, validateBlueprint, type Blueprint } from '@vehok/blueprint';
import { alignVoice, retimeBlueprint } from './align.ts';
import { measureText, resolveFont } from './fonts.ts';
import { indexVideo } from './indexer.ts';
import { LAYOUTS } from './layout.ts';
import { ffmpeg } from './proc.ts';
import { probe } from './probe.ts';
import { renderBlueprint, type RenderReport } from './render.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string', short: 'o' },
    source: { type: 'string' },
    voice: { type: 'string' },
    background: { type: 'string' },
    logo: { type: 'string' },
    fonts: { type: 'string', multiple: true },
    gpu: { type: 'boolean', default: false },
    layout: { type: 'string' },
    story: { type: 'string' },
    threshold: { type: 'string' },
    work: { type: 'string' },
  },
});

const [cmd, ...rest] = positionals;
const log = (...a: unknown[]) => console.log(...a);
const fail = (msg: string): never => {
  console.error(`\n✗ ${msg}`);
  process.exit(1);
};

async function readBlueprint(file: string): Promise<Blueprint> {
  const data = JSON.parse(await readFile(file, 'utf8'));
  const v = validateBlueprint(data);
  if (!v.ok) fail(`Blueprint ไม่ผ่านการตรวจ:\n- ${v.errors.join('\n- ')}`);
  return data as Blueprint;
}

function subtitleMeasure(bp: Blueprint, fontDirs: string[]) {
  const preset = LAYOUTS[bp.styling.layout];
  const font = resolveFont(bp.styling.font_family, 'bold', fontDirs);
  const maxWidth = preset.subtitle.maxX - preset.subtitle.minX - preset.subtitle.outline * 2;
  return { measure: (t: string) => measureText(font.file, t, preset.subtitle.fontSize), maxWidth };
}

function progressBar(label: string) {
  let last = -1;
  return (f: number) => {
    const pct = Math.floor(f * 100);
    if (pct === last || pct % 5 !== 0) return;
    last = pct;
    process.stdout.write(`\r${label} ${'█'.repeat(pct / 5).padEnd(20, '░')} ${pct}%`);
    if (pct === 100) process.stdout.write('\n');
  };
}

function printReport(r: RenderReport) {
  log(`\n✓ ${r.out}`);
  log(`  ${r.width}x${r.height} · ${(r.durationMs / 1000).toFixed(2)} วินาที · ${r.frames ?? '?'} เฟรม (คาด ${r.expectedFrames}) · ใช้เวลา ${(r.elapsedMs / 1000).toFixed(1)} วินาที`);
  log(`  ฟอนต์ซับ: ${r.fonts.subtitle.family}${r.fonts.subtitle.fallback ? ' (ฟอนต์สำรอง)' : ''} · การ์ด: ${r.fonts.cardBold.family}`);
  for (const w of r.warnings) log(`  ! ${w}`);
}

/** วิดีโอต้นฉบับสังเคราะห์: เปลี่ยนสี/ลายทุก 20 วินาที ให้ครอปและการเคลื่อนไหวเห็นชัด */
async function makeSyntheticSource(file: string, durationMs: number) {
  const d = (durationMs / 1000).toFixed(3);
  await ffmpeg([
    '-y',
    '-f', 'lavfi', '-i', `testsrc2=s=960x540:r=30:d=${d}`,
    '-f', 'lavfi', '-i', `sine=f=330:r=48000:d=${d}`,
    '-vf', "hue=h='floor(t/20)*47':s=1.2,drawgrid=w=120:h=120:t=2:c=white@0.25",
    '-af', 'volume=0.05',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-g', '30',
    '-c:a', 'aac', '-b:a', '64k',
    file,
  ]);
}

/** เสียงพากย์แทน: เสียงหึ่งเป็นช่วง ๆ ตามย่อหน้า คั่นด้วยความเงียบ 0.45 วินาที (ให้ align หาจุดหายใจได้) */
async function makePlaceholderVoice(file: string, bp: Blueprint) {
  const parts: string[] = [];
  const inputs: string[] = [];
  bp.timeline.forEach((seg, i) => {
    const speech = Math.max(0.6, (seg.end_ms - seg.start_ms) / 1000 - 0.45);
    inputs.push('-f', 'lavfi', '-i', `sine=f=${180 + i * 25}:r=48000:d=${speech.toFixed(3)}`);
    parts.push(`[${i}:a]volume=0.25,tremolo=f=5:d=0.6,apad=pad_dur=0.45[p${i}]`);
  });
  const n = bp.timeline.length;
  parts.push(`${bp.timeline.map((_, i) => `[p${i}]`).join('')}concat=n=${n}:v=0:a=1[a]`);
  await ffmpeg(['-y', ...inputs, '-filter_complex', parts.join(';'), '-map', '[a]', '-c:a', 'pcm_s16le', file]);
}

/** ภาพพื้นหลังแทน PS-Logo-Short_bg.jpg */
async function makePlaceholderBackground(file: string) {
  await ffmpeg([
    '-y', '-f', 'lavfi', '-i', 'gradients=s=1080x1920:c0=0x16324A:c1=0x07090D:x0=540:y0=0:x1=540:y1=1920:n=2:d=1',
    '-vf', 'drawgrid=w=54:h=54:t=1:c=white@0.04', '-frames:v', '1', file,
  ]);
}

async function main() {
  const fontDirs = (values.fonts ?? []).map((f) => resolve(f));
  switch (cmd) {
    case 'probe': {
      if (!rest[0]) fail('ระบุไฟล์: probe <วิดีโอ>');
      log(JSON.stringify(await probe(rest[0]), null, 2));
      break;
    }
    case 'index': {
      if (!rest[0] || !values.out) fail('ระบุ: index <วิดีโอ> --out <โฟลเดอร์>');
      const t0 = Date.now();
      const idx = await indexVideo(rest[0], {
        outDir: values.out!,
        sceneThreshold: values.threshold ? Number(values.threshold) : undefined,
        onProgress: (stage, detail) => process.stdout.write(`\r${stage} ${detail ?? ''}`.padEnd(60)),
      });
      log(`\n✓ ${idx.shots.length} ช็อต จากวิดีโอ ${(idx.media.durationMs / 1000).toFixed(0)} วินาที · ใช้เวลา ${((Date.now() - t0) / 1000).toFixed(1)} วินาที`);
      log(`  ${join(resolve(values.out!), 'index.json')}`);
      break;
    }
    case 'align': {
      if (!rest[0] || !values.voice || !values.out) fail('ระบุ: align <blueprint.json> --voice <เสียง> --out <ไฟล์.json>');
      const bp = await readBlueprint(rest[0]);
      const { measure, maxWidth } = subtitleMeasure(bp, fontDirs);
      const aligned = await alignVoice(values.voice!, bp.timeline.map((s) => s.text), measure, maxWidth);
      const next = retimeBlueprint(bp, aligned);
      const v = validateBlueprint(next);
      if (!v.ok) fail(`Blueprint หลังจับเวลาไม่ผ่าน:\n- ${v.errors.join('\n- ')}`);
      await writeFile(values.out!, JSON.stringify(next, null, 2), 'utf8');
      log(`✓ จับเวลาเสียง ${(aligned.voiceMs / 1000).toFixed(2)} วินาที · ${aligned.paragraphs.length} ย่อหน้า${aligned.matched ? '' : ' (หาจุดหายใจไม่ครบ บางรอยต่อใช้ตำแหน่งประมาณ)'}`);
      break;
    }
    case 'render': {
      if (!rest[0] || !values.source || !values.out) fail('ระบุ: render <blueprint.json> --source <วิดีโอ> --out <ไฟล์.mp4>');
      const bp = await readBlueprint(rest[0]);
      const out = resolve(values.out!);
      const report = await renderBlueprint(bp, {
        source: values.source!,
        voice: values.voice,
        background: values.background,
        logo: values.logo,
        out,
        workDir: values.work ?? join(dirname(out), '_work', bp.clip_id),
        fontDirs,
        encoder: values.gpu ? 'nvenc' : 'x264',
        onProgress: progressBar('เรนเดอร์'),
      });
      printReport(report);
      break;
    }
    case 'demo': {
      const { sampleBlueprint, SAMPLE_SOURCE_MS } = await import('./sample.ts');
      const layout = LayoutSchema.parse(values.layout ?? 'plainsight_v3_3');
      const dir = resolve(values.out ?? 'demo-out');
      await mkdir(dir, { recursive: true });
      const source = join(dir, 'source.mp4');
      const bg = join(dir, 'background.png');
      const voice = join(dir, 'voice.wav');

      if (!existsSync(source)) {
        log('สร้างวิดีโอต้นฉบับสังเคราะห์ (ครั้งแรกครั้งเดียว)…');
        await makeSyntheticSource(source, SAMPLE_SOURCE_MS);
      }
      if (!existsSync(bg)) await makePlaceholderBackground(bg);

      const draft = sampleBlueprint(Number(values.story ?? 1), layout);
      await writeFile(join(dir, 'blueprint.draft.json'), JSON.stringify(draft, null, 2), 'utf8');
      log('สร้างเสียงพากย์แทน (ยังไม่มี TTS จริง)…');
      await makePlaceholderVoice(voice, draft);

      const { measure, maxWidth } = subtitleMeasure(draft, fontDirs);
      const aligned = await alignVoice(voice, draft.timeline.map((s) => s.text), measure, maxWidth);
      const bp = retimeBlueprint(draft, aligned);
      await writeFile(join(dir, 'blueprint.json'), JSON.stringify(bp, null, 2), 'utf8');
      log(`จับเวลาเสียง: ${aligned.paragraphs.length} ย่อหน้า ${aligned.matched ? 'ตรงทุกรอยต่อ' : 'บางรอยต่อใช้ตำแหน่งประมาณ'}`);

      const report = await renderBlueprint(bp, {
        source,
        voice,
        background: layout === 'plainsight_v3_3' ? bg : null,
        logo: values.logo ?? null,
        out: join(dir, `${bp.clip_id}_${layout}.mp4`),
        workDir: join(dir, '_work', `${bp.clip_id}_${layout}`),
        fontDirs,
        encoder: values.gpu ? 'nvenc' : 'x264',
        onProgress: progressBar('เรนเดอร์'),
      });
      printReport(report);
      break;
    }
    default:
      log('คำสั่ง: probe | index | align | render | demo  (ดูรายละเอียดหัวไฟล์ src/cli.ts)');
  }
}

main().catch((err: Error) => fail(err.message));
