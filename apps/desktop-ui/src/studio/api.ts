/** ชนิดข้อมูลที่ได้จาก Electron main (apps/desktop/src/main.ts) ผ่าน window.shortforge */

export interface StudioSettings {
  assetsDir: string;
  logo: string;
  background: string;
  specFile: string;
  ffmpeg: string;
  subtitleFont: string;
  tts: { provider: 'google' | 'elevenlabs'; googleVoice: string; googleRate: number; elevenVoice: string; elevenModel: string };
  lastEpisode: string;
}

export interface SettingsView {
  settings: StudioSettings;
  resolved: { background: string; logo: string; spec: string };
  keys: { claude: boolean; google: boolean; elevenlabs: boolean };
  ffmpegOk: boolean;
  encryption: boolean;
  writerModel: string;
  version: string;
}

export interface VisualCue {
  paragraph: number;
  ranges: { start_ms: number; end_ms: number; shot_ref: string | null }[];
  label: string | null;
  note: string;
  credit: string | null;
}

export interface Handoff {
  id: string;
  type: string;
  onScreenText: string | null;
  coverCard: string | null;
  coverTitle: string | null;
  coverSubtitle: string | null;
  voice: string[];
  subtitles: string[];
  visuals: VisualCue[];
  closingQuestion: string | null;
  warnings: string[];
}

export interface ShortScript {
  id: string;
  name: string;
  type: string;
  file: string;
  origin: 'shortforge' | 'room3';
  voice: string | null;
  video: string | null;
  handoff: Handoff;
  voiceChars: number;
}

export interface EpisodeView {
  dir: string;
  code: string;
  title: string;
  finalVideo: string | null;
  long: { writer: string | null; editor: string | null; voiceover: string | null; srt: string | null };
  topic: string | null;
  scripts: ShortScript[];
  out: { root: string; script: string; voice: string; video: string };
  nextS: number;
  missing: string[];
  indexed: boolean;
  shotCount: number;
  durationMs: number | null;
}

export interface TtsVoice {
  id: string;
  name: string;
  detail: string;
}

export interface JobEvent {
  job: 'index' | 'writer' | 'tts' | 'render';
  state?: 'running' | 'done' | 'error';
  stage?: string;
  detail?: string;
  item?: string;
  pct?: number;
  message?: string;
  out?: string;
}

export interface WriteResult {
  written: string[];
  notes: string;
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number };
  episode: EpisodeView;
}

export interface RenderResult {
  results: { name: string; out: string; warnings: string[]; durationMs: number; elapsedMs: number }[];
  episode: EpisodeView;
}

export interface ShortForgeApi {
  getSettings(): Promise<SettingsView>;
  setSettings(patch: Partial<StudioSettings>): Promise<boolean>;
  setSecret(name: 'claude' | 'google' | 'elevenlabs', value: string): Promise<boolean>;
  pickFolder(title: string): Promise<string | null>;
  pickFile(title: string, ext: string[]): Promise<string | null>;
  openPath(p: string): Promise<string>;
  showInFolder(p: string): Promise<void>;
  cancel(job: string): Promise<void>;
  scanEpisode(dir: string): Promise<EpisodeView>;
  indexEpisode(dir: string): Promise<EpisodeView>;
  writeShorts(dir: string, opts: { count?: number; types?: string[]; note?: string }): Promise<WriteResult>;
  listVoices(provider: 'google' | 'elevenlabs'): Promise<TtsVoice[]>;
  generateVoices(dir: string, names: string[]): Promise<{ done: { name: string; durationMs: number }[]; episode: EpisodeView }>;
  renderShorts(dir: string, names: string[]): Promise<RenderResult>;
  onJob(fn: (e: JobEvent) => void): () => void;
}

declare global {
  interface Window {
    shortforge?: ShortForgeApi;
  }
}

/** path ในเครื่อง → file:// URL (รองรับภาษาไทย ช่องว่าง และ #) */
export function fileUrl(p: string): string {
  const parts = p.replace(/\\/g, '/').split('/');
  return 'file:///' + parts.map((s, i) => (i === 0 && /^[A-Za-z]:$/.test(s) ? s : encodeURIComponent(s))).join('/');
}

/** ข้อความ error จาก IPC มีคำนำหน้า "Error invoking remote method 'x': Error: " ตัดออก */
export function errText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '');
}
