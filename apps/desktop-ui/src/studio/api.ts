/** ชนิดข้อมูลที่ได้จาก Electron main (apps/desktop/src/main.ts) ผ่าน window.shortforge */

export type PlanId = 'basic' | 'pro';
export type WriterModel = 'claude-sonnet-5-5' | 'claude-opus-5-5';
export type TtsProvider = 'google' | 'elevenlabs';

export interface Plan {
  id: PlanId;
  name: string;
  priceThb: number;
  monthlyCredits: number;
  channels: number;
  models: WriterModel[];
  customNote: boolean;
  customCharacter: boolean;
  elevenlabs: boolean;
  renderToggles: boolean;
}

export interface Channel {
  id: string;
  name: string;
  assetsDir: string;
  logo: string;
  background: string;
  specFile: string;
  character: string;
}

export interface ShowOptions {
  subtitles: boolean;
  topicCard: boolean;
  cards: boolean;
  logo: boolean;
}

export interface StudioSettings {
  plan: PlanId;
  channels: Channel[];
  activeChannel: string;
  writerModel: WriterModel;
  show: ShowOptions;
  ffmpeg: string;
  subtitleFont: string;
  tts: { provider: TtsProvider; googleVoice: string; googleRate: number; elevenVoice: string; elevenModel: string };
  lastEpisode: string;
}

export interface Credits {
  month: string;
  total: number;
  used: number;
  remaining: number;
  log: { at: string; item: string; cost: number; model: string }[];
}

export interface SettingsView {
  settings: StudioSettings;
  channel: Channel;
  found: { backgrounds: string[]; logos: string[]; specs: string[]; fonts: number };
  resolved: { background: string; logo: string; spec: string; character: string };
  keys: { claude: boolean; google: boolean; elevenlabs: boolean };
  ffmpegOk: boolean;
  ffmpegVersion: string;
  encryption: boolean;
  plan: Plan;
  plans: Record<PlanId, Plan>;
  formulas: { name: string; hint: string; minPlan: PlanId; locked: boolean }[];
  creditCost: Record<WriterModel, number>;
  modelLabel: Record<WriterModel, string>;
  ideaModel: WriterModel;
  writerModel: WriterModel;
  extraChannelThb: number;
  defaultCharacter: string;
  credits: Credits;
  version: string;
  logDir: string;
  packaged: boolean;
}

export interface SystemInfo {
  os: string;
  cpu: string;
  cores: number;
  ramGb: number;
  gpu: string;
  nvenc: boolean;
  cacheFreeGb: number | null;
  episodeFreeGb: number | null;
  issues: string[];
  ready: boolean;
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

export interface Idea {
  id: string;
  title: string;
  type: string;
  summary: string;
  script: string | null;
}

export interface EpisodeView {
  dir: string;
  code: string;
  title: string;
  finalVideo: string | null;
  sources: { videos: string[]; texts: { file: string; role: string; chars: number }[]; subs: string[] };
  topic: string | null;
  topicSource: 'user' | 'ai' | 'tags' | null;
  ideas: Idea[];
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
  gender: 'male' | 'female' | '';
}

export interface JobEvent {
  job: 'index' | 'ideas' | 'writer' | 'tts' | 'render';
  state?: 'running' | 'done' | 'error';
  stage?: string;
  detail?: string;
  item?: string;
  pct?: number;
  message?: string;
  out?: string;
}

export interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface IdeasResult {
  added: string[];
  usage: Usage;
  episode: EpisodeView;
}

export interface WriteResult {
  written: string[];
  failed: { title: string; reason: string }[];
  usage: Usage;
  spent: number;
  model: WriterModel;
  episode: EpisodeView;
}

export interface RenderResult {
  results: { name: string; out: string; warnings: string[]; durationMs: number; elapsedMs: number }[];
  episode: EpisodeView;
}

export type SettingsPatch = Partial<Omit<StudioSettings, 'tts' | 'show' | 'channels'>> & { tts?: Partial<StudioSettings['tts']>; show?: Partial<ShowOptions> };

export interface ShortForgeApi {
  getSettings(): Promise<SettingsView>;
  setSettings(patch: SettingsPatch): Promise<boolean>;
  setChannel(id: string, patch: Partial<Omit<Channel, 'id'>>): Promise<boolean>;
  addChannel(name: string): Promise<string>;
  removeChannel(id: string): Promise<boolean>;
  setSecret(name: 'claude' | 'google' | 'elevenlabs', value: string): Promise<boolean>;
  pickFolder(title: string): Promise<string | null>;
  pickFile(title: string, ext: string[]): Promise<string | null>;
  openPath(p: string): Promise<string>;
  showInFolder(p: string): Promise<void>;
  cancel(job: string): Promise<void>;
  systemInfo(dir?: string): Promise<SystemInfo>;
  netSpeed(): Promise<{ mbps: number; latencyMs: number }>;
  readImage(path: string): Promise<string>;
  saveImage(kind: 'logo' | 'background', dataUrl: string): Promise<string>;
  scanEpisode(dir: string): Promise<EpisodeView>;
  indexEpisode(dir: string): Promise<EpisodeView>;
  setTopic(dir: string, topic: string): Promise<EpisodeView>;
  findIdeas(dir: string, opts: { count?: number; types?: string[]; note?: string }): Promise<IdeasResult>;
  removeIdeas(dir: string, ids: string[]): Promise<EpisodeView>;
  writeShorts(dir: string, ideaIds: string[]): Promise<WriteResult>;
  listVoices(provider: TtsProvider): Promise<TtsVoice[]>;
  previewVoice(provider: TtsProvider, voice: string): Promise<string>;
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

export const baseName = (p: string | null | undefined) => (p ? p.split(/[\\/]/).pop()! : '');
