/**
 * ขั้นที่ 2: แต่งบท Short ด้วย Claude ตามกฎห้องเขียนบท (เช่น Plainsight Shorts — Script Writer HCBR V.1.3)
 *
 * ไฟล์กฎทั้งไฟล์เป็น system prompt (แคชไว้ รอบต่อไปถูกลง) · ข้อมูลของตอนส่งเป็นข้อความผู้ใช้
 * ผลลัพธ์คือบล็อกส่งต่อ (หัวข้อ 8.2) ต่อกัน → แยกเป็นไฟล์ละหนึ่ง Short
 * ใช้ API key ของผู้ใช้เอง (เก็บในเครื่อง) ยังไม่ผ่านระบบเครดิตของ Vehok
 */
import Anthropic from '@anthropic-ai/sdk';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import type { Episode } from './episode.ts';
import { parseHandoff, type Handoff } from './handoff.ts';
import type { MediaIndex } from './indexer.ts';

export const WRITER_MODEL = 'claude-opus-5-5';

export interface WriteOptions {
  apiKey: string;
  /** เนื้อหาไฟล์กฎห้องเขียนบท */
  spec: string;
  episode: Episode;
  index?: MediaIndex | null;
  /** จำนวน Short ที่ต้องการ (ไม่ใส่ = มากที่สุดเท่าที่ข้อมูลพอตามกฎ) */
  count?: number;
  /** ประเภทที่ต้องการ เช่น ["สาระ","ดราม่า"] (ไม่ใส่ = ตามกฎ) */
  types?: string[];
  /** คำสั่งเพิ่มเติมจากผู้ใช้ */
  note?: string;
  onProgress?: (p: { chars: number; blocks: number }) => void;
  signal?: AbortSignal;
}

export interface WrittenShort {
  id: string;
  type: string;
  /** ชื่อไฟล์ไม่มีนามสกุล: PS035-S11_สาระ */
  name: string;
  text: string;
  handoff: Handoff;
}

export interface WriteResult {
  shorts: WrittenShort[];
  /** ข้อความนอกบล็อก (ถ้ามี) เช่น เหตุผลที่ข้ามบางประเภท */
  notes: string;
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number };
  stopReason: string | null;
}

const fmt = (ms: number) => {
  const s = ms / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
};

async function section(title: string, file: string | null): Promise<string> {
  if (!file) return '';
  return `\n\n<file name="${basename(file)}" role="${title}">\n${(await readFile(file, 'utf8')).trim()}\n</file>`;
}

export async function buildWriterPrompt(o: Omit<WriteOptions, 'apiKey' | 'spec'>): Promise<string> {
  const ep = o.episode;
  const video = ep.finalVideo ? basename(ep.finalVideo) : `${ep.code}.mp4`;
  const existing = ep.scripts.length
    ? ep.scripts.map((s) => `- ${s.name}.txt · ฮุก: ${s.handoff.voice[0] ?? ''}`).join('\n')
    : '(ยังไม่มี)';
  const lines = [
    `งานนี้รันในโปรแกรม ShortForge Desktop ไม่ใช่แชต ไม่มีเครื่องมืออ่านหรือเขียนไฟล์ และไม่มีใครตอบระหว่างทาง`,
    `ข้อมูลทั้งหมดของตอน ${ep.code} อยู่ในข้อความนี้แล้ว โปรแกรมจะบันทึกไฟล์ให้เอง จึงข้ามส่วนของกฎที่พูดถึงเครื่องมือ device การบันทึกไฟล์ ไฟล์รวมคำอธิบาย และตารางสรุปในแชต`,
    ``,
    `ทำตามหัวข้อ 7 ข้อ 1–5 แล้วตอบด้วยบล็อกส่งต่อ (หัวข้อ 8.2) ของทุก Short ต่อกันเท่านั้น ตั้งแต่ === ${ep.code}-S# === ถึง === END === ไม่ต้องมีเครื่องหมายโค้ดบล็อก`,
    `ถ้ามีเรื่องที่ต้องแจ้ง (ประเภทที่ข้ามเพราะข้อมูลไม่พอ คำถามที่ตัดทิ้ง) เขียนได้ไม่เกิน 3 บรรทัดหลังบล็อกสุดท้าย`,
    ``,
    `- เลข S เริ่มที่ S${ep.nextS} และเรียงต่อกัน`,
    `- ไฟล์เสียง: ShortForge\\voice\\${ep.code}-S#_ประเภท.wav`,
    `- คลิปไฟนอลชื่อ ${video} timecode ใน [ภาพ] ใช้เฉพาะที่มีในไฟล์ข้างล่าง (Cue sheet ในไฟล์ Editor, ซับคลิปไฟนอล .srt หรือรายการช็อต) ห้ามแต่ง`,
    `- ทุกย่อหน้าใน [ภาพ] ต้องมีช่วงเวลา m:ss.ss–m:ss.ss อย่างน้อยหนึ่งช่วง และรวมกันควรยาวพอกับเสียงพากย์ของย่อหน้านั้น`,
    o.count ? `- แต่ง ${o.count} Short` : `- แต่งให้ได้มากที่สุดตามหัวข้อ 3.1`,
    o.types?.length ? `- ประเภทที่ต้องการ: ${o.types.join(' · ')}` : '',
    o.note ? `- คำสั่งเพิ่มเติมจากผู้ใช้: ${o.note}` : '',
    ``,
    `Short เดิมของตอนนี้ (ห้ามซ้ำคำถามหรือฮุก):`,
    existing,
  ];
  let body = lines.filter((l) => l !== '').join('\n');
  body += await section('Writer', ep.long.writer);
  body += await section('Editor (Cue sheet)', ep.long.editor);
  body += await section('Voiceover', ep.long.voiceover);
  body += await section('ซับของคลิปไฟนอล', ep.long.srt);
  if (o.index) {
    const shots = o.index.shots.map((s) => `#${s.number} ${fmt(s.start_ms)}–${fmt(s.end_ms)}`).join('\n');
    body += `\n\n<file name="${ep.code}_shots.txt" role="รายการช็อตของคลิปไฟนอล (ตรวจจับรอยตัดอัตโนมัติ ใช้เป็นแหล่ง timecode จริง)">\n${shots}\n</file>`;
  }
  return body;
}

/** แยกบล็อก === PS###-S# === … === END === และเรียงเลข S ใหม่ให้ต่อจาก nextS เสมอ */
export function splitBlocks(text: string, code: string, nextS: number): { shorts: WrittenShort[]; notes: string } {
  const re = /===\s*(PS\d+-S\d+)\s*===[\s\S]*?===\s*END\s*===/g;
  const shorts: WrittenShort[] = [];
  let s = nextS;
  for (const m of text.matchAll(re)) {
    const id = `${code}-S${s++}`;
    let block = m[0].replace(m[1], id).replace(/\r\n/g, '\n').trim();
    const type = /^ประเภท:\s*(.+)$/m.exec(block)?.[1].trim().split(/\s|\//)[0] || 'สาระ';
    const name = `${id}_${type}`;
    block = block.replace(/^ไฟล์เสียง:.*$/m, `ไฟล์เสียง: ShortForge\\voice\\${name}.wav`);
    shorts.push({ id, type, name, text: block + '\n', handoff: parseHandoff(block) });
  }
  const notes = text.replace(re, '').trim();
  return { shorts, notes };
}

export async function writeShorts(o: WriteOptions): Promise<WriteResult> {
  const client = new Anthropic({ apiKey: o.apiKey });
  const prompt = await buildWriterPrompt(o);
  const stream = client.beta.messages.stream(
    {
      model: WRITER_MODEL,
      max_tokens: 64000,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'high' },
      // ถ้าโมเดลหลักปฏิเสธ ให้ API ส่งต่อให้โมเดลสำรองในคำขอเดียวกัน
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [{ type: 'text', text: o.spec, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: prompt }],
    },
    { signal: o.signal },
  );
  let text = '';
  stream.on('text', (delta) => {
    text += delta;
    o.onProgress?.({ chars: text.length, blocks: (text.match(/===\s*END\s*===/g) ?? []).length });
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new Error('AI ปฏิเสธการแต่งบทนี้ ลองเปลี่ยนคำสั่งเพิ่มเติมแล้วแต่งใหม่');
  const full = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  const { shorts, notes } = splitBlocks(full || text, o.episode.code, o.episode.nextS);
  if (shorts.length === 0) throw new Error(`AI ไม่ได้ส่งบล็อกส่งต่อกลับมา${msg.stop_reason === 'max_tokens' ? ' (ยาวเกินขีดจำกัด)' : ''}`);
  return {
    shorts,
    notes,
    stopReason: msg.stop_reason,
    usage: {
      input: msg.usage.input_tokens,
      output: msg.usage.output_tokens,
      cacheRead: msg.usage.cache_read_input_tokens ?? 0,
      cacheWrite: msg.usage.cache_creation_input_tokens ?? 0,
    },
  };
}
