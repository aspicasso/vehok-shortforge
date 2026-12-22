/**
 * ขั้นที่ 4: เจนเสียงพากย์จาก [บทพากย์] ของบล็อกส่งต่อ
 *
 * - แบบพื้นฐาน: Google (API key ของผู้ใช้) เลือกเส้นทางจากชนิดของ key
 *     key ขึ้นต้น AIza → Google Cloud Text-to-Speech
 *     key ขึ้นต้น AQ.  → Gemini TTS (key จาก Google AI Studio ซึ่ง Cloud Text-to-Speech ไม่รับ)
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
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
/** รุ่นที่รองรับภาษาไทย (รุ่น lite ยังไม่รองรับ) */
const GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';

/** key จาก Google AI Studio ขึ้นต้น AQ. ใช้ได้กับ Gemini API เท่านั้น */
export const isGeminiKey = (key: string) => /^AQ\./.test(key.trim());

const GEMINI_VOICES: [name: string, gender: 'male' | 'female', style: string][] = [
  ['Kore', 'female', 'หนักแน่น'], ['Aoede', 'female', 'สบายๆ'], ['Leda', 'female', 'วัยรุ่น'], ['Zephyr', 'female', 'สดใส'],
  ['Autonoe', 'female', 'สดใส'], ['Callirrhoe', 'female', 'ผ่อนคลาย'], ['Despina', 'female', 'นุ่มนวล'], ['Erinome', 'female', 'ชัดเจน'],
  ['Laomedeia', 'female', 'ร่าเริง'], ['Achernar', 'female', 'นุ่ม'], ['Gacrux', 'female', 'ผู้ใหญ่'], ['Pulcherrima', 'female', 'ตรงไปตรงมา'],
  ['Vindemiatrix', 'female', 'อ่อนโยน'], ['Sulafat', 'female', 'อบอุ่น'],
  ['Charon', 'male', 'ให้ข้อมูล'], ['Puck', 'male', 'ร่าเริง'], ['Fenrir', 'male', 'ตื่นเต้น'], ['Orus', 'male', 'หนักแน่น'],
  ['Enceladus', 'male', 'เสียงลม'], ['Iapetus', 'male', 'ชัดเจน'], ['Umbriel', 'male', 'ผ่อนคลาย'], ['Algieba', 'male', 'นุ่มนวล'],
  ['Algenib', 'male', 'แหบห้าว'], ['Rasalgethi', 'male', 'ให้ข้อมูล'], ['Alnilam', 'male', 'หนักแน่น'], ['Schedar', 'male', 'เรียบ'],
  ['Achird', 'male', 'เป็นมิตร'], ['Zubenelgenubi', 'male', 'กันเอง'], ['Sadachbia', 'male', 'มีชีวิตชีวา'], ['Sadaltager', 'male', 'รอบรู้'],
];

/** ชื่อเสียงของ Gemini จากค่าที่ผู้ใช้เลือกไว้ (รับชื่อแบบ Cloud เช่น th-TH-Chirp3-HD-Kore ด้วย) */
function geminiVoice(voice: string): string {
  const name = voice.trim().replace(/^[a-z]{2,3}-[A-Z]{2}-Chirp3-HD-/, '');
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(name) || /^[a-z]{2,3}-[A-Z]{2}-/.test(name)) {
    throw new Error(`เสียง "${voice}" ใช้กับ key จาก Google AI Studio ไม่ได้ เลือกเสียงใหม่จากรายการ (เช่น Kore หรือ Charon)`);
  }
  return name;
}

/** หาเสียง base64 ในคำตอบของ Interactions API (steps[].content[] ที่ type เป็น audio) */
function findAudio(node: unknown): { data: string; mime: string } | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findAudio(n);
      if (hit) return hit;
    }
    return null;
  }
  const o = node as Record<string, unknown>;
  if (o.type === 'audio' && typeof o.data === 'string' && o.data.length > 100) {
    return { data: o.data, mime: typeof o.mime_type === 'string' ? o.mime_type : 'audio/wav' };
  }
  for (const v of Object.values(o)) {
    const hit = findAudio(v);
    if (hit) return hit;
  }
  return null;
}

async function synthesizeGemini(cfg: TtsConfig, text: string): Promise<{ bytes: Buffer; ext: string }> {
  const rate = cfg.speakingRate ?? 1;
  const style = rate >= 1.15 ? 'speaking rapidly' : rate >= 1.05 ? 'speaking slightly faster than normal' : rate <= 0.9 ? 'speaking slowly' : '';
  const res = await fetch(`${GEMINI}/interactions`, {
    method: 'POST',
    headers: { 'x-goog-api-key': cfg.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: GEMINI_TTS_MODEL,
      input: [{ type: 'user_input', content: [{ type: 'text', text, ...(style ? { annotations: [{ type: 'speech_metadata', style }] } : {}) }] }],
      response_format: { type: 'audio' },
      generation_config: { speech_config: [{ voice: geminiVoice(cfg.voice) }] },
    }),
  });
  if (!res.ok) await failed(res, 'Gemini TTS');
  const audio = findAudio(await res.json());
  if (!audio) throw new Error('Gemini TTS ไม่ได้ส่งเสียงกลับมา');
  const pcm = Buffer.from(audio.data, 'base64');
  // ค่าเริ่มต้นเป็น WAV 24 kHz ถ้าได้ PCM ดิบ (audio/l16) ให้ใส่หัว WAV เอง
  if (pcm.subarray(0, 4).toString('latin1') === 'RIFF') return { bytes: pcm, ext: 'wav' };
  return { bytes: Buffer.concat([wavHeader(pcm.length, 24000), pcm]), ext: 'wav' };
}

async function failed(res: Response, who: string): Promise<never> {
  let detail = '';
  try {
    type Err = { error?: { message?: string }; detail?: { message?: string } | string };
    const body = (await res.json()) as Err | Err[];
    const j = Array.isArray(body) ? (body[0] ?? {}) : body;
    detail = j.error?.message ?? (typeof j.detail === 'string' ? j.detail : j.detail?.message) ?? '';
  } catch {
    /* ไม่ใช่ JSON */
  }
  // key ที่ผูกกับ service account ใช้กับ Cloud Text-to-Speech ไม่ได้ (key AQ. จาก AI Studio ถูกส่งไป Gemini TTS ก่อนถึงตรงนี้)
  if (who === 'Google TTS' && res.status === 401 && /API keys are not supported/i.test(detail)) {
    throw new Error(
      'Google Cloud Text-to-Speech ไม่รับ key ชนิดนี้ ใช้ key จาก Google AI Studio (ขึ้นต้น AQ.) หรือ API key มาตรฐานของ Cloud Console (ขึ้นต้น AIza) แทน',
    );
  }
  const hint = res.status === 401 || res.status === 403 ? ' (ตรวจ API key ในหน้าตั้งค่า)' : '';
  throw new Error(`${who} ตอบ ${res.status}${hint}${detail ? `: ${detail}` : ''}`);
}

export async function listVoices(provider: TtsProvider, apiKey: string): Promise<TtsVoice[]> {
  if (provider === 'google' && isGeminiKey(apiKey)) {
    return GEMINI_VOICES.map(([name, gender, style]) => ({ id: name, name, detail: style, gender }));
  }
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
  if (cfg.provider === 'google' && isGeminiKey(cfg.apiKey)) return synthesizeGemini(cfg, text);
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

function wavHeader(dataBytes: number, rate = RATE): Buffer {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + dataBytes, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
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
