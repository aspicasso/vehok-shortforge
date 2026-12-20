import { FFPROBE, run } from './proc.ts';

export interface MediaInfo {
  durationMs: number;
  width: number | null;
  height: number | null;
  fps: number | null;
  hasVideo: boolean;
  hasAudio: boolean;
  /** จำนวนเฟรมของสตรีมภาพ ถ้า container บอกไว้ */
  frames: number | null;
}

interface ProbeStream {
  codec_type?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  nb_frames?: string;
  duration?: string;
}

function parseRate(rate: string | undefined): number | null {
  if (!rate) return null;
  const [n, d] = rate.split('/').map(Number);
  if (!n || !d) return null;
  return n / d;
}

export async function probe(file: string): Promise<MediaInfo> {
  const res = await run(FFPROBE, ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file]);
  if (res.code !== 0) throw new Error(`อ่านไฟล์ไม่ได้: ${file}\n${res.stderr.trim()}`);
  const data = JSON.parse(res.stdout) as { format?: { duration?: string }; streams?: ProbeStream[] };
  const streams = data.streams ?? [];
  const video = streams.find((s) => s.codec_type === 'video');
  const audio = streams.find((s) => s.codec_type === 'audio');
  const seconds = Number(data.format?.duration ?? video?.duration ?? audio?.duration ?? 0);
  return {
    durationMs: Math.round(seconds * 1000),
    width: video?.width ?? null,
    height: video?.height ?? null,
    fps: parseRate(video?.avg_frame_rate),
    hasVideo: Boolean(video),
    hasAudio: Boolean(audio),
    frames: video?.nb_frames ? Number(video.nb_frames) : null,
  };
}
