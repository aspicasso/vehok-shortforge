/**
 * ขั้นที่ 4: เจนเสียงพากย์จาก [บทพากย์] ของบล็อกส่งต่อ
 *
 * - แบบพื้นฐาน: Google Cloud Text-to-Speech (API key ของผู้ใช้)
 * - แบบโปร: ElevenLabs (API key + voice id ของผู้ใช้)
 *
 * เจนทีละย่อหน้า แล้วต่อกันโดยเว้นเงียบระหว่างย่อหน้า (ช่วงหายใจ) ตัวจับจุดหายใจจึงแบ่งย่อหน้าได้ตรงทุกรอยต่อ
 * ผลลัพธ์: WAV 48 kHz โมโน 16 บิต
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { ffmpeg } from './proc.ts';

export type TtsProvider = 'google' | 'elevenlabs';

export interface TtsVoice {
  id: string;
  name: string;
  detail: string;
  gender: 'male' | 'female' | '';
}

export interface TtsConfig {
  provider: TtsProvider;
  apiKey: string;
  voice: string;
  /** Google: ความเร็ว 0.25–2 (1 = ปกติ) */
  speakingRate?: number;
  /** ElevenLabs: รุ่นโมเดล เช่น eleven_v3 */
  model?: string;
}

export interface TtsResult {
  file: string;
  durationMs: number;
  paragraphs: number;
  chars: number;
}

const RATE = 48000;
const GAP_MS = 450;
const HEAD_MS = 120;
const TAIL_MS = 250;

const GOOGLE = 'https://texttospeech.googleapis.com/v1';
const ELEVEN = 'https://api.elevenlabs.io/v1';

async function failed(res: Response, who: string): Promise<never> {
  let detail = '';
  try {
    const j = (await res.json()) as { error?: { message?: string }; detail?: { message?: string } | string };
    detail = j.error?.message ?? (typeof j.detail === 'string' ? j.detail : j.detail?.message) ?? '';
  } catch {
    /* ไม่ใช่ JSON */
  }
  // key ที่ขึ้นต้น AQ. (ผูกกับ service account หรือสร้างจาก AI Studio / Vertex) ใช้กับ Text-to-Speech ไม่ได้
  if (who === 'Google TTS' && res.status === 401 && /API keys are not supported/i.test(detail)) {
    throw new Error(
      'Google ไม่รับ key ชนิดนี้กับ Text-to-Speech ต้องใช้ API key แบบมาตรฐาน (ขึ้นต้น AIza)\n' +
        'สร้างที่ Google Cloud Console → APIs & Services → Credentials → Create credentials → API key ' +
        'โดยไม่ติ๊ก "Authenticate API calls through a service account" แล้วเปิด Cloud Text-to-Speech API ในโปรเจกต์เดียวกัน',
    );
  }
  const hint = res.status === 401 || res.status === 403 ? ' (ตรวจ API key ในหน้าตั้งค่า)' : '';
  throw new Error(`${who} ตอบ ${res.status}${hint}${detail ? `: ${detail}` : ''}`);
}

export async function listVoices(provider: TtsProvider, apiKey: string): Promise<TtsVoice[]> {
  if (provider === 'google') {
    const res = await fetch(`${GOOGLE}/voices?languageCode=th-TH`, { headers: { 'X-Goog-Api-Key': apiKey } });
    if (!res.ok) await failed(res, 'Google TTS');
    const j = (await res.json()) as { voices?: { name: string; ssmlGender?: string; naturalSampleRateHertz?: number }[] };
    const tier = (n: string) => (/Chirp3-HD/.test(n) ? 0 : /Chirp/.test(n) ? 1 : /Neural2|Wavenet/.test(n) ? 2 : 3);
    return (j.voices ?? [])
      .sort((a, b) => tier(a.name) - tier(b.name) || a.name.localeCompare(b.name))
      .map((v) => ({
        id: v.name,
        name: v.name.replace(/^th-TH-/, ''),
        detail: /Chirp3-HD/.test(v.name) ? 'เสียงธรรมชาติ' : /Neural2|Wavenet/.test(v.name) ? 'เสียงดี' : 'มาตรฐาน',
        gender: v.ssmlGender === 'FEMALE' ? ('female' as const) : v.ssmlGender === 'MALE' ? ('male' as const) : ('' as const),
      }));
  }
  const res = await fetch(`${ELEVEN}/voices`, { headers: { 'xi-api-key': apiKey } });
  if (!res.ok) await failed(res, 'ElevenLabs');
  const j = (await res.json()) as { voices?: { voice_id: string; name: string; category?: string; labels?: Record<string, string> }[] };
  return (j.voices ?? []).map((v) => ({
    id: v.voice_id,
    name: v.name,
    detail: [v.labels?.accent, v.category].filter(Boolean).join(' · '),
    gender: v.labels?.gender === 'female' ? ('female' as const) : v.labels?.gender === 'male' ? ('male' as const) : ('' as const),
  }));
}

/** เสียงหนึ่งย่อหน้า → ไฟล์เสียงดิบจากผู้ให้บริการ (WAV หรือ MP3) */
async function synthesize(cfg: TtsConfig, text: string): Promise<{ bytes: Buffer; ext: string }> {
  if (cfg.provider === 'google') {
    const res = await fetch(`${GOOGLE}/text:synthesize`, {
      method: 'POST',
      headers: { 'X-Goog-Api-Key': cfg.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: 'th-TH', name: cfg.voice },
        audioConfig: {
          audioEncoding: 'LINEAR16',
          sampleRateHertz: RATE,
          ...(cfg.speakingRate && cfg.speakingRate !== 1 ? { speakingRate: cfg.speakingRate } : {}),
        },
      }),
    });
    if (!res.ok) await failed(res, 'Google TTS');
    const j = (await res.json()) as { audioContent?: string };
    if (!j.audioContent) throw new Error('Google TTS ไม่ได้ส่งเสียงกลับมา');
    return { bytes: Buffer.from(j.audioContent, 'base64'), ext: 'wav' };
  }
  const res = await fetch(`${ELEVEN}/text-to-speech/${encodeURIComponent(cfg.voice)}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': cfg.apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: cfg.model || 'eleven_v3' }),
  });
  if (!res.ok) await failed(res, 'ElevenLabs');
  return { bytes: Buffer.from(await res.arrayBuffer()), ext: 'mp3' };
}

/** เสียงตัวอย่างสั้นๆ ให้ผู้ใช้ฟังก่อนเลือก (ไฟล์ดิบจากผู้ให้บริการ) */
export async function previewVoice(cfg: TtsConfig, text: string, outBase: string): Promise<string> {
  if (!cfg.voice) throw new Error('ยังไม่ได้เลือกเสียงพากย์');
  const { bytes, ext } = await synthesize(cfg, text);
  const file = `${outBase}.${ext}`;
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, bytes);
  return file;
}

function wavHeader(dataBytes: number): Buffer {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + dataBytes, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(dataBytes, 40);
  return h;
}

const silence = (ms: number) => Buffer.alloc(Math.round((RATE * ms) / 1000) * 2);

export async function generateVoice(
  cfg: TtsConfig,
  paragraphs: string[],
  outFile: string,
  onProgress?: (done: number, total: number) => void,
): Promise<TtsResult> {
  const texts = paragraphs.map((p) => p.trim()).filter(Boolean);
  if (texts.length === 0) throw new Error('บทพากย์ว่าง');
  if (!cfg.apiKey) throw new Error(`ยังไม่ได้ใส่ API key ของ ${cfg.provider === 'google' ? 'Google Cloud TTS' : 'ElevenLabs'} ในหน้าตั้งค่า`);
  if (!cfg.voice) throw new Error('ยังไม่ได้เลือกเสียงพากย์');
  const tmp = join(dirname(outFile), `.tts-${process.pid}-${Date.now()}`);
  await mkdir(tmp, { recursive: true });
  try {
    const parts: Buffer[] = [silence(HEAD_MS)];
    for (let i = 0; i < texts.length; i++) {
      onProgress?.(i, texts.length);
      const { bytes, ext } = await synthesize(cfg, texts[i]);
      const src = join(tmp, `p${i}.${ext}`);
      const raw = join(tmp, `p${i}.raw`);
      await writeFile(src, bytes);
      // ตัดความเงียบหัว-ท้ายของแต่ละย่อหน้า แล้วแปลงเป็น PCM เดียวกันทั้งหมด
      await ffmpeg([
        '-y', '-i', src,
        '-af', 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse',
        '-ac', '1', '-ar', String(RATE), '-f', 's16le', raw,
      ]);
      parts.push(await readFile(raw));
      parts.push(silence(i < texts.length - 1 ? GAP_MS : TAIL_MS));
    }
    onProgress?.(texts.length, texts.length);
    const data = Buffer.concat(parts);
    await mkdir(dirname(outFile), { recursive: true });
    await writeFile(outFile, Buffer.concat([wavHeader(data.length), data]));
    return {
      file: outFile,
      durationMs: Math.round((data.length / 2 / RATE) * 1000),
      paragraphs: texts.length,
      chars: texts.join('').replace(/\s/g, '').length,
    };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
