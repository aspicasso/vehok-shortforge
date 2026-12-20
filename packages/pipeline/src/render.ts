/**
 * ขั้นที่ 6: เรนเดอร์ Blueprint เป็น MP4 1080x1920 ด้วย FFmpeg ในเครื่อง
 *
 * ลำดับชั้น (ล่าง → บน): พื้นหลัง → ภาพจากคลิปต้นฉบับ (ครอป/เคลื่อนไหวตาม Blueprint) → ค้างท้าย
 * → การ์ด/ซับ (.ass ผ่าน libass) → โลโก้ (ชั้นบนสุด) แล้วใส่เสียงพากย์ที่ปรับความดังเป็น −14 LUFS
 */
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { timecodeToMs, validateBlueprint, type Blueprint, type ShotRef } from '@vehok/blueprint';
import { buildAss } from './ass.ts';
import { fontMetrics, measureText, resolveFont, type ResolvedFont } from './fonts.ts';
import { LAYOUTS, type Box } from './layout.ts';
import { ffmpeg } from './proc.ts';
import { probe, type MediaInfo } from './probe.ts';

export type Encoder = 'x264' | 'nvenc';

export interface RenderOptions {
  /** ไฟล์วิดีโอต้นฉบับในเครื่อง */
  source: string;
  /** เสียงพากย์ (Mode B) ถ้าไม่ใส่: Mode A ใช้เสียงต้นฉบับ, Mode B ใช้ความเงียบ */
  voice?: string | null;
  /** ภาพพื้นหลังคงที่ (เลย์เอาต์ plainsight_v3_3) */
  background?: string | null;
  /** โลโก้ PNG โปร่งใส: ถ้าเป็น 1080x1920 วางเต็มเฟรมที่ 0:0 ไม่งั้นย่อลงกรอบ styling.logo.box */
  logo?: string | null;
  out: string;
  /** โฟลเดอร์ทำงาน (.ass, ฟอนต์, filter graph) */
  workDir: string;
  fontDirs?: string[];
  encoder?: Encoder;
  onProgress?: (fraction: number) => void;
}

export interface RenderReport {
  out: string;
  durationMs: number;
  frames: number | null;
  expectedFrames: number;
  width: number | null;
  height: number | null;
  fonts: { subtitle: ResolvedFont; cardBold: ResolvedFont; cardRegular: ResolvedFont };
  warnings: string[];
  elapsedMs: number;
}

const sec = (ms: number) => (ms / 1000).toFixed(3);

interface FlatShot extends ShotRef {
  durMs: number;
  /** จำนวนเฟรมของช็อต = เฟรมที่ปัดแล้วของจุดจบ − ของจุดเริ่ม (รวมทั้งคลิปจึงไม่คลาดสะสม) */
  frames: number;
  /** ความยาวช่วงภาพในต้นฉบับ (source_end − source_start) */
  srcMs: number;
}

/** ครอปตามสัดส่วนของเฟรมต้นฉบับ แล้วปรับให้ได้สัดส่วนของกรอบภาพปลายทางพอดี (ตัดส่วนเกินจากกึ่งกลาง) */
function cropExpr(shot: ShotRef, src: MediaInfo, target: Box): { w: number; h: number; x: number; y: number } {
  const W = src.width ?? 1920;
  const H = src.height ?? 1080;
  let w = shot.crop.width * W;
  let h = shot.crop.height * H;
  let x = shot.crop.x * W;
  let y = shot.crop.y * H;
  const want = target.w / target.h;
  if (w / h > want) {
    const nw = h * want;
    x += (w - nw) / 2;
    w = nw;
  } else if (w / h < want) {
    const nh = w / want;
    y += (h - nh) / 2;
    h = nh;
  }
  const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2);
  return { w: even(w), h: even(h), x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)) };
}

/** filter ของ 1 ช็อต: ครอป → การเคลื่อนไหว → ขนาดกรอบภาพ → ความยาวตรงตาม Blueprint */
function shotFilter(input: number, shot: FlatShot, src: MediaInfo, pic: Box, fps: number, label: string): string {
  const d = shot.durMs / 1000;
  const tail = [
    `fps=${fps},setsar=1,format=yuv420p,`,
    `trim=duration=${(shot.srcMs / 1000).toFixed(3)},setpts=PTS-STARTPTS,`,
    `tpad=stop_mode=clone:stop_duration=${(d + 1).toFixed(3)},trim=end_frame=${shot.frames},setpts=PTS-STARTPTS`,
  ].join('');

  if (shot.fit === 'contain') {
    // เห็นทั้งเฟรม (หลังครอปตาม Blueprint) วางกึ่งกลางบนภาพเดียวกันที่ขยายเต็มกรอบแล้วเบลอ
    const W = src.width ?? 1920;
    const H = src.height ?? 1080;
    const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2);
    const cw = even(shot.crop.width * W);
    const ch = even(shot.crop.height * H);
    const cx = Math.round(shot.crop.x * W);
    const cy = Math.round(shot.crop.y * H);
    const a = `${label}a`;
    const b = `${label}b`;
    return [
      `[${input}:v]crop=${cw}:${ch}:${cx}:${cy},split[${a}][${b}]`,
      `[${b}]scale=${Math.round(pic.w / 4)}:${Math.round(pic.h / 4)}:force_original_aspect_ratio=increase,crop=${Math.round(pic.w / 4)}:${Math.round(pic.h / 4)},boxblur=8:2,scale=${pic.w}:${pic.h}:flags=bicubic,eq=brightness=-0.22:saturation=0.8,setsar=1[${b}2]`,
      `[${a}]scale=${pic.w}:${pic.h}:force_original_aspect_ratio=decrease:flags=bicubic,setsar=1[${a}2]`,
      `[${b}2][${a}2]overlay=(W-w)/2:(H-h)/2,${tail}[${label}]`,
    ].join(';\n');
  }

  const c = cropExpr(shot, src, pic);
  const parts: string[] = [`[${input}:v]`];
  switch (shot.motion) {
    case 'pan_left_to_right':
    case 'pan_right_to_left': {
      // ใช้กรอบ 88% แล้วเลื่อนข้ามกรอบเดิมตลอดช่วง
      const pw = Math.floor((c.w * 0.88) / 2) * 2;
      const ph = Math.floor((c.h * 0.88) / 2) * 2;
      const span = c.w - pw;
      const from = shot.motion === 'pan_left_to_right' ? c.x : c.x + span;
      const dir = shot.motion === 'pan_left_to_right' ? '+' : '-';
      parts.push(
        `crop=w=${pw}:h=${ph}:x='${from}${dir}${span}*min(t/${d.toFixed(3)}\\,1)':y=${c.y + Math.round((c.h - ph) / 2)}:exact=1,`,
        `scale=${pic.w}:${pic.h}:flags=bicubic,`,
      );
      break;
    }
    case 'zoom_in':
    case 'zoom_out': {
      // zoompan บนภาพขยาย ลดอาการภาพสั่นจากการปัดเศษ แต่จำกัดด้านยาวไม่เกิน 2400px
      // (ขยาย 2 เท่าทั้งเฟรม 1080x1920 ช้ากว่าเลย์เอาต์ภาพกลาง 1:1 ราว 3-4 เท่า)
      const frames = Math.max(1, Math.round(d * fps));
      const z = shot.motion === 'zoom_in' ? `1+0.12*on/${frames}` : `1.12-0.12*on/${frames}`;
      const up = Math.min(2, 2400 / Math.max(pic.w, pic.h));
      const even = (v: number) => Math.round(v / 2) * 2;
      parts.push(
        `crop=${c.w}:${c.h}:${c.x}:${c.y},`,
        `scale=${even(pic.w * up)}:${even(pic.h * up)}:flags=bicubic,fps=${fps},`,
        `zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${pic.w}x${pic.h}:fps=${fps},`,
      );
      break;
    }
    default:
      parts.push(`crop=${c.w}:${c.h}:${c.x}:${c.y},scale=${pic.w}:${pic.h}:flags=bicubic,`);
  }
  // tail: ใช้ภาพแค่ source_start..source_end ตาม Blueprint (ไม่ล้นไปฉากถัดไป) ถ้าช่วงนั้นสั้นกว่าเวลาบนจอ ค้างเฟรมสุดท้าย
  // (ไม่ยืดหรือเร่งภาพ) แล้วตัดเป็นจำนวนเฟรมเต็มนับสะสมจากต้นคลิป ไม่งั้นเศษเฟรมของแต่ละช็อตหายไปรวมกันหลายเฟรม
  parts.push(
    tail,
    `[${label}]`,
  );
  return parts.join('');
}

interface LoudnessMeasure {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
}

/** รอบแรกของ loudnorm: วัดความดังของเสียงพากย์ (คืน null ถ้าวัดไม่ได้ เช่น เสียงเงียบทั้งไฟล์) */
async function measureLoudness(file: string, durMs: number): Promise<LoudnessMeasure | null> {
  const res = await ffmpeg(['-i', file, '-t', sec(durMs), '-af', 'aresample=48000,loudnorm=I=-14:TP=-2:LRA=11:print_format=json', '-f', 'null', '-']);
  const json = /\{[^{}]*"input_i"[^{}]*\}/.exec(res.stderr)?.[0];
  if (!json) return null;
  const m = JSON.parse(json) as LoudnessMeasure;
  return Number.isFinite(Number(m.input_i)) ? m : null;
}

export async function renderBlueprint(bp: Blueprint, opts: RenderOptions): Promise<RenderReport> {
  const t0 = Date.now();
  const check = validateBlueprint(bp);
  if (!check.ok) throw new Error(`Blueprint ไม่ผ่านการตรวจ:\n- ${check.errors.join('\n- ')}`);

  const warnings: string[] = [];
  const preset = LAYOUTS[bp.styling.layout];
  const fps = bp.output.fps;
  const totalMs = bp.duration_ms;
  const voiceMs = bp.audio.voice_duration_ms;
  const holdMs = bp.end_hold.duration_ms;
  const work = resolve(opts.workDir);
  await mkdir(join(work, 'fonts'), { recursive: true });

  const src = await probe(opts.source);
  if (!src.hasVideo) throw new Error('ไฟล์ต้นฉบับไม่มีภาพ');

  // ---- ฟอนต์: คัดลอกเฉพาะไฟล์ที่ใช้ไปไว้ในโฟลเดอร์ทำงาน ให้ libass ไม่ไปหยิบฟอนต์อื่นของเครื่อง ----
  const fontDirs = opts.fontDirs ?? [];
  const fonts = {
    subtitle: resolveFont(bp.styling.font_family, 'bold', fontDirs),
    cardBold: resolveFont('Noto Sans Thai', 'bold', fontDirs),
    cardRegular: resolveFont('Noto Sans Thai', 'regular', fontDirs),
  };
  if (fonts.subtitle.fallback) {
    warnings.push(`ไม่พบฟอนต์ "${bp.styling.font_family}" ในเครื่อง จึงใช้ ${fonts.subtitle.family} แทน (ติดตั้งฟอนต์ หรือส่ง --fonts <โฟลเดอร์>)`);
  }
  for (const f of new Set(Object.values(fonts).map((f) => f.file))) await copyFile(f, join(work, 'fonts', basename(f)));

  const ass = buildAss(bp, preset, { subtitle: fonts.subtitle.family, cardBold: fonts.cardBold.family, cardRegular: fonts.cardRegular.family }, {
    subtitle: (t) => measureText(fonts.subtitle.file, t, preset.subtitle.fontSize),
    cardBold: (t, s) => measureText(fonts.cardBold.file, t, s),
    cardRegular: (t, s) => measureText(fonts.cardRegular.file, t, s),
    metrics: {
      subtitle: fontMetrics(fonts.subtitle.file),
      cardBold: fontMetrics(fonts.cardBold.file),
      cardRegular: fontMetrics(fonts.cardRegular.file),
    },
  });
  warnings.push(...ass.warnings);
  await writeFile(join(work, 'clip.ass'), ass.text, 'utf8');

  // ---- อินพุต ----
  const args: string[] = ['-y'];
  const filters: string[] = [];
  let n = 0;

  const bgFile = opts.background && existsSync(opts.background) ? resolve(opts.background) : null;
  if (preset.background === 'image' && !bgFile) warnings.push('ไม่มีภาพพื้นหลัง จึงใช้สีพื้นเข้มแทน (ส่ง --background <ไฟล์>)');
  const bgIdx = n++;
  if (preset.background === 'image' && bgFile) {
    args.push('-loop', '1', '-framerate', String(fps), '-t', sec(totalMs), '-i', bgFile);
  } else {
    args.push('-f', 'lavfi', '-t', sec(totalMs), '-i', `color=c=0x0B0D12:s=1080x1920:r=${fps}`);
  }

  const toFrame = (ms: number) => Math.round((ms * fps) / 1000);
  const shots: FlatShot[] = bp.timeline.flatMap((seg) =>
    seg.shots.map((s) => ({
      ...s,
      durMs: s.out_end_ms - s.out_start_ms,
      frames: Math.max(1, toFrame(s.out_end_ms) - toFrame(s.out_start_ms)),
      srcMs: Math.max(1000 / fps, timecodeToMs(s.source_end) - timecodeToMs(s.source_start)),
    })),
  );
  for (const s of shots) {
    if (s.srcMs + 1000 / fps < s.durMs) {
      warnings.push(`ช็อต ${s.shot_id} มีภาพ ${(s.srcMs / 1000).toFixed(1)} วินาที แต่ต้องอยู่บนจอ ${(s.durMs / 1000).toFixed(1)} วินาที จึงค้างเฟรมสุดท้าย`);
    }
  }
  const shotIdx: number[] = [];
  for (const s of shots) {
    const start = timecodeToMs(s.source_start);
    if (start >= src.durationMs) throw new Error(`ช็อต ${s.shot_id} เริ่มที่ ${s.source_start} เกินความยาวคลิปต้นฉบับ`);
    shotIdx.push(n++);
    // -ss ก่อน -i = seek เร็ว; อ่านเผื่อ 0.5 วินาทีแล้วตัดด้วย trim ให้ตรงเฟรม
    args.push('-ss', sec(start), '-t', sec(s.srcMs + 500), '-i', resolve(opts.source));
  }

  const voiceFile = opts.voice ? resolve(opts.voice) : null;
  const voiceIdx = voiceFile ? n++ : -1;
  if (voiceFile) args.push('-i', voiceFile);

  const logoFile = opts.logo && existsSync(opts.logo) ? resolve(opts.logo) : null;
  const logoIdx = logoFile ? n++ : -1;
  if (logoFile) args.push('-loop', '1', '-framerate', String(fps), '-t', sec(totalMs), '-i', logoFile);
  if (bp.styling.logo && !logoFile) warnings.push('Blueprint มีโลโก้ แต่ไม่ได้ส่งไฟล์โลโก้มา จึงไม่ได้วาง (ส่ง --logo <ไฟล์ .png>)');

  // ---- ภาพ ----
  const pic = preset.picture;
  shots.forEach((s, i) => filters.push(shotFilter(shotIdx[i], s, src, pic, fps, `s${i}`)));
  filters.push(`${shots.map((_, i) => `[s${i}]`).join('')}concat=n=${shots.length}:v=1:a=0,tpad=stop_mode=clone:stop_duration=${sec(holdMs)}[pic]`);

  if (preset.background === 'blur') {
    filters.push(
      `[pic]split[pfg][pbg]`,
      // เบลอที่ความละเอียด 1/4 แล้วขยายกลับ: ภาพเหมือนกันแต่เร็วกว่าเบลอเต็มเฟรมหลายเท่า
      `[pbg]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=6:2,scale=1080:1920:flags=bicubic,eq=brightness=-0.18:saturation=0.85,setsar=1[bgv]`,
      `[bgv][pfg]overlay=${pic.x}:${pic.y}:shortest=1[comp]`,
    );
  } else {
    filters.push(
      `[${bgIdx}:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=${fps},format=yuv420p[bgv]`,
      `[bgv][pic]overlay=${pic.x}:${pic.y}:shortest=1[comp]`,
    );
  }

  // .ass อ้างแบบ path สัมพัทธ์จากโฟลเดอร์ทำงาน (เลี่ยงการ escape ไดรฟ์ C: ใน filter)
  filters.push(`[comp]subtitles=filename=clip.ass:fontsdir=fonts:shaping=complex[subd]`);

  if (logoFile) {
    const logoInfo = await probe(logoFile);
    const full = logoInfo.width === 1080 && logoInfo.height === 1920;
    const box = bp.styling.logo?.box;
    if (full || !box) {
      filters.push(`[${logoIdx}:v]format=rgba[lg]`, `[subd][lg]overlay=0:0:shortest=1,format=yuv420p[vout]`);
    } else {
      filters.push(
        `[${logoIdx}:v]format=rgba,scale=${box.width}:${box.height}:force_original_aspect_ratio=decrease[lg]`,
        `[subd][lg]overlay=${box.x}+(${box.width}-w)/2:${box.y}+(${box.height}-h)/2:shortest=1,format=yuv420p[vout]`,
      );
    }
  } else {
    filters.push(`[subd]format=yuv420p[vout]`);
  }

  // ---- เสียง ----
  // เผื่อ headroom ให้ตัวเข้ารหัส AAC: ถ้าจำกัดที่ −1 dB พอดี true peak หลังเข้ารหัสจะเกิน −1 dBTP
  const loud = 'loudnorm=I=-14:TP=-2:LRA=11,alimiter=limit=0.75:level=false';
  // หมายเหตุ: แบบ 2 รอบด้านล่างตั้ง TP −2 เผื่อการเข้ารหัส AAC (ตั้ง −1.5 แล้ววัดผลจริงได้ −1.0 dBTP พอดีเส้น)
  if (voiceFile) {
    // loudnorm 2 รอบ: วัดก่อน แล้วปรับแบบเชิงเส้น ได้ −14 LUFS ตรงกว่าแบบรอบเดียวโดยไม่บีบเสียงพากย์
    const m = await measureLoudness(voiceFile, voiceMs);
    const twoPass = m
      ? `loudnorm=I=-14:TP=-2:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,alimiter=limit=0.84:level=false`
      : loud;
    filters.push(`[${voiceIdx}:a]aresample=48000,atrim=0:${sec(voiceMs)},${twoPass},apad=whole_dur=${sec(totalMs)},atrim=0:${sec(totalMs)}[aout]`);
  } else if (bp.audio_mode === 'original_recut' && src.hasAudio) {
    shots.forEach((s, i) =>
      filters.push(
        `[${shotIdx[i]}:a]aresample=48000,atrim=duration=${sec(s.srcMs)},apad,atrim=duration=${sec(s.durMs)},asetpts=PTS-STARTPTS[a${i}]`,
      ),
    );
    filters.push(
      `${shots.map((_, i) => `[a${i}]`).join('')}concat=n=${shots.length}:v=0:a=1,${loud},apad=whole_dur=${sec(totalMs)},atrim=0:${sec(totalMs)}[aout]`,
    );
  } else {
    if (bp.audio_mode === 'ai_rewrite_tts') warnings.push('Mode B แต่ไม่ได้ส่งไฟล์เสียงพากย์ คลิปนี้จึงไม่มีเสียง (ส่ง --voice <ไฟล์>)');
    filters.push(`anullsrc=r=48000:cl=stereo,atrim=0:${sec(totalMs)}[aout]`);
  }

  const graph = join(work, 'graph.txt');
  await writeFile(graph, filters.join(';\n'), 'utf8');

  const encoderArgs = (e: Encoder) =>
    e === 'nvenc'
      ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '21', '-b:v', '0']
      : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20'];
  const out = resolve(opts.out);
  const encode = (e: Encoder) =>
    ffmpeg(
      [
        ...args,
        '-/filter_complex', graph,
        '-map', '[vout]', '-map', '[aout]',
        '-r', String(fps), '-t', sec(totalMs),
        ...encoderArgs(e),
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '192k', '-ac', '2',
        '-movflags', '+faststart',
        out,
      ],
      {
        cwd: work,
        onStderrLine: (line) => {
          const m = /time=(\d+):(\d+):([\d.]+)/.exec(line);
          if (m && opts.onProgress) {
            const t = (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000;
            opts.onProgress(Math.min(1, t / totalMs));
          }
        },
      },
    );

  const wanted = opts.encoder ?? 'x264';
  try {
    await encode(wanted);
  } catch (err) {
    // NVENC ใช้ไม่ได้ (ไดรเวอร์เก่ากว่าที่ FFmpeg ต้องการ / ไม่มีการ์ด NVIDIA) → เรนเดอร์ด้วย CPU แทน
    if (wanted !== 'nvenc' || !/nvenc|nvcuda|Cannot load|driver/i.test((err as Error).message)) throw err;
    const reason = /minimum required Nvidia driver[^\n]*/i.exec((err as Error).message)?.[0] ?? 'NVENC ใช้งานไม่ได้';
    warnings.push(`ใช้การ์ดจอเรนเดอร์ไม่ได้ (${reason.trim()}) จึงเรนเดอร์ด้วย CPU แทน`);
    await encode('x264');
  }

  const info = await probe(out);
  const expectedFrames = Math.round((totalMs / 1000) * fps);
  if (info.width !== 1080 || info.height !== 1920) warnings.push(`ขนาดผลลัพธ์ ${info.width}x${info.height} ไม่ใช่ 1080x1920`);
  if (Math.abs(info.durationMs - totalMs) > 1000 / fps + 30) warnings.push(`ความยาว ${info.durationMs}ms ไม่ตรงกับ Blueprint ${totalMs}ms`);
  if (info.frames !== null && Math.abs(info.frames - expectedFrames) > 1) {
    warnings.push(`จำนวนเฟรม ${info.frames} ไม่ตรงกับที่คาด ${expectedFrames}`);
  }

  return {
    out,
    durationMs: info.durationMs,
    frames: info.frames,
    expectedFrames,
    width: info.width,
    height: info.height,
    fonts,
    warnings,
    elapsedMs: Date.now() - t0,
  };
}
