/**
 * เรียก ffmpeg / ffprobe แบบไม่ผ่าน shell (ส่ง argv ตรง ๆ กันปัญหา escape ของ path ภาษาไทยและช่องว่าง)
 */
import { spawn } from 'node:child_process';

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface RunOptions {
  cwd?: string;
  /** เรียกทุกบรรทัดของ stderr (ffmpeg เขียน progress/log ออก stderr) */
  onStderrLine?: (line: string) => void;
}

export let FFMPEG = process.env.SHORTFORGE_FFMPEG ?? 'ffmpeg';
export let FFPROBE = process.env.SHORTFORGE_FFPROBE ?? 'ffprobe';

/** โปรแกรมเดสก์ท็อปตั้งที่อยู่ ffmpeg จากหน้าตั้งค่า (ว่าง = หาใน PATH) */
export function setFfmpegPaths(ffmpegPath?: string | null, ffprobePath?: string | null): void {
  FFMPEG = ffmpegPath || process.env.SHORTFORGE_FFMPEG || 'ffmpeg';
  FFPROBE = ffprobePath || (ffmpegPath ? ffmpegPath.replace(/ffmpeg(\.exe)?$/i, (_m, e) => `ffprobe${e ?? ''}`) : null) || process.env.SHORTFORGE_FFPROBE || 'ffprobe';
}

export function run(cmd: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, windowsHide: true });
    let stdout = '';
    let stderr = '';
    let pending = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => {
      stderr += d;
      if (!opts.onStderrLine) return;
      pending += d;
      const lines = pending.split(/\r?\n|\r/);
      pending = lines.pop() ?? '';
      lines.forEach((l) => opts.onStderrLine!(l));
    });
    child.on('error', (err) =>
      reject(new Error(`เรียก ${cmd} ไม่ได้: ${err.message} (ติดตั้ง FFmpeg แล้วหรือยัง หรือกำหนด SHORTFORGE_FFMPEG)`)),
    );
    child.on('close', (code) => resolve({ code: code ?? -1, stdout, stderr }));
  });
}

/** เรียก ffmpeg แล้วโยน error พร้อม log ท้าย ๆ ถ้าไม่สำเร็จ */
export async function ffmpeg(args: string[], opts: RunOptions = {}): Promise<RunResult> {
  const res = await run(FFMPEG, ['-hide_banner', '-nostdin', ...args], opts);
  if (res.code !== 0) {
    const tail = res.stderr.trim().split(/\r?\n/).slice(-15).join('\n');
    throw new Error(`ffmpeg ล้มเหลว (exit ${res.code})\n${tail}`);
  }
  return res;
}
