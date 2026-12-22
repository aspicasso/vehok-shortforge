/**
 * ขั้นที่ 2–3: แต่งบท Short ด้วย Claude แบบสองจังหวะ เพื่อไม่เสียต้นทุนกับเรื่องที่ไม่ได้ใช้
 *
 *   1) หาเรื่อง (listIdeas): ได้แค่หัวเรื่อง + เรื่องย่อหนึ่งบรรทัดต่อเรื่อง ถูกและเร็ว ไม่หักเครดิต
 *   2) แต่งเต็ม (writeShorts): เฉพาะเรื่องที่ผู้ใช้เลือก ได้บล็อกส่งต่อ ไฟล์ละหนึ่ง Short (หักเครดิตที่ชั้นแอป)
 *
 * system prompt = กฎการแต่ง (ไฟล์กฎของช่อง หรือกฎมาตรฐานในโปรแกรม) + คาแรกเตอร์ของช่อง
 * ข้อมูลของตอนส่งเป็นบล็อกแรกของข้อความผู้ใช้และแคชไว้ จังหวะที่ 2 จึงอ่านจากแคช
 */
import Anthropic from '@anthropic-ai/sdk';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import type { Episode, Idea } from './episode.ts';
import { parseHandoff, type Handoff } from './handoff.ts';
import type { MediaIndex } from './indexer.ts';
import { DEFAULT_CHARACTER, IDEA_MODEL, type WriterModel } from './plan.ts';

export interface WriterBase {
  apiKey: string;
  /** เนื้อหาไฟล์กฎของช่อง (ไม่ใส่ = กฎมาตรฐานในโปรแกรม) */
  spec?: string | null;
  /** คาแรกเตอร์ผู้เล่าของช่อง */
  character?: string | null;
  episode: Episode;
  index?: MediaIndex | null;
  signal?: AbortSignal;
}

export interface IdeaOptions extends WriterBase {
  /** จำนวนเรื่องที่ต้องการ (ไม่ใส่ = ให้ AI เลือกตามเนื้อหา) */
  count?: number;
  types?: string[];
  note?: string;
}

export interface WriteOptions extends WriterBase {
  model: WriterModel;
  /** เรื่องที่เลือกให้แต่งเต็ม ตามลำดับ */
  ideas: Idea[];
  note?: string;
  onProgress?: (p: { chars: number; blocks: number }) => void;
}

export interface WrittenShort {
  id: string;
  type: string;
  /** ชื่อไฟล์ไม่มีนามสกุล: PS035-S11_สาระ */
  name: string;
  text: string;
  handoff: Handoff;
}

export interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface WriteResult {
  shorts: WrittenShort[];
  /** ข้อความนอกบล็อก (ถ้ามี) เช่น เหตุผลที่ข้ามบางเรื่อง */
  notes: string;
  usage: Usage;
  stopReason: string | null;
}

export interface IdeaResult {
  topic: string | null;
  ideas: Omit<Idea, 'id' | 'script'>[];
  usage: Usage;
}

/** กฎมาตรฐาน: ใช้เมื่อช่องไม่มีไฟล์กฎของตัวเอง รูปแบบบล็อกตรงกับที่ห้องตัดต่ออ่าน */
export const DEFAULT_SPEC = `คุณเป็นคนเขียนบท YouTube Shorts ภาษาไทย ยาว 25–40 วินาที จากข้อมูลของคลิปยาวหนึ่งตอน

หลักการ
- หนึ่ง Short ตอบคำถามเดียว หรือเล่าประเด็นเดียว จบในตัว ไม่ต้องดูคลิปยาวก่อน
- โครง HCBR สี่ถึงหกย่อหน้า: HOOK (ประโยคแรกทำให้อยากรู้ต่อ) → CONTEXT (พื้นที่ต้องรู้) → BUT (จุดพลิก หรือสิ่งที่คนเข้าใจผิด) → REVEAL (คำตอบ)
- ใช้เฉพาะข้อเท็จจริงที่มีในข้อมูลของตอน ห้ามแต่งตัวเลข ชื่อ หรือคำพูดขึ้นเอง
- แต่ละ Short ห้ามซ้ำคำถาม ฮุก หรือช่วงภาพหลักกับ Short อื่นของตอนเดียวกัน
- ย่อหน้าหนึ่งคือหนึ่งช่วงหายใจ ยาว 1–2 ประโยค บทพากย์รวม 330–420 ตัวอักษร
- [บทพากย์] เขียนตัวเลขและตัวย่อเป็นคำอ่าน ส่วน [ซับ] เนื้อความเดียวกันแต่ใช้ตัวเลขอารบิก จำนวนย่อหน้าต้องเท่ากัน

รูปแบบคำตอบ (บล็อกส่งต่อ) หนึ่งบล็อกต่อหนึ่ง Short ตามนี้ทุกบรรทัด

=== รหัสตอน-S1 ===
ประเภท: สาระ
ไฟล์เสียง: ShortForge\\voice\\รหัสตอน-S1_สาระ.wav
คำบนจอ: คำถามหรือวลีสั้นไม่เกิน 22 ตัวอักษร

ปก-การ์ด: หัวข้อสั้นของตอน
ปก-หัวเรื่อง: หัวเรื่องบนปก ไม่เกิน 30 ตัวอักษร
ปก-บรรทัดรอง: บรรทัดรองบนปก

[บทพากย์]
ย่อหน้าที่หนึ่ง

ย่อหน้าที่สอง

[ซับ]
ย่อหน้าที่หนึ่ง

ย่อหน้าที่สอง

[ภาพ]
ย่อหน้า 1: 0:10.80–0:15.50 — ภาพที่เห็นในช่วงนี้ · HOOK
ย่อหน้า 2: 1:02.00–1:09.40 — ภาพที่เห็นในช่วงนี้ · CONTEXT

คำถามปิดบนจอ: คำถามชวนคอมเมนต์หนึ่งประโยค
=== END ===

กติกาของ [ภาพ]
- หนึ่งบรรทัดต่อหนึ่งย่อหน้า ขึ้นต้นว่า "ย่อหน้า N:" ตามด้วยช่วงเวลาในคลิปไฟนอลแบบ m:ss.ss–m:ss.ss อย่างน้อยหนึ่งช่วง (หลายช่วงคั่นด้วย " · ")
- ช่วงเวลารวมของย่อหน้าควรยาวพอกับเสียงพากย์ของย่อหน้านั้น (ราว 15 ตัวอักษรต่อวินาที)
- ปิดบรรทัดด้วย " · HOOK" " · CONTEXT" " · BUT" หรือ " · REVEAL"
- ถ้าภาพเป็นกราฟ ตาราง หรือภาพหน้าจอ ให้เขียนคำนั้นในคำอธิบาย`;

const fmt = (ms: number) => {
  const s = ms / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
};

const ROLE: Record<string, string> = {
  writer: 'บทของตอน (Writer)',
  editor: 'บทตัดต่อ / Cue sheet (Editor)',
  voiceover: 'บทพากย์ของตอน (Voiceover)',
  transcript: 'ถอดเสียงของตอน',
  text: 'ข้อความของตอน',
};

/** ข้อมูลของตอนทั้งหมดเป็นข้อความเดียว (ไม่ขึ้นกับตัวเลือกของผู้ใช้ จึงแคชได้ข้ามสองจังหวะ) */
export async function buildSources(ep: Episode, index?: MediaIndex | null): Promise<string> {
  const video = ep.finalVideo ? basename(ep.finalVideo) : `${ep.code}.mp4`;
  let body = `ข้อมูลของตอน ${ep.code} (${ep.title}) คลิปไฟนอลชื่อ ${video}${index ? ` ยาว ${fmt(index.media.durationMs)}` : ''}`;
  for (const t of ep.sources.texts) {
    body += `\n\n<file name="${basename(t.file)}" role="${ROLE[t.role]}">\n${(await readFile(t.file, 'utf8')).trim()}\n</file>`;
  }
  for (const f of ep.sources.subs) {
    body += `\n\n<file name="${basename(f)}" role="ซับของคลิปไฟนอล (เวลาจริง)">\n${(await readFile(f, 'utf8')).trim()}\n</file>`;
  }
  if (index) {
    const shots = index.shots.map((s) => `#${s.number} ${fmt(s.start_ms)}–${fmt(s.end_ms)}`).join('\n');
    body += `\n\n<file name="${ep.code}_shots.txt" role="รายการช็อตของคลิปไฟนอล (ตรวจจับรอยตัดอัตโนมัติ เวลาจริง)">\n${shots}\n</file>`;
  }
  return body;
}

function system(o: WriterBase): Anthropic.Beta.BetaTextBlockParam[] {
  const spec = o.spec?.trim() || DEFAULT_SPEC;
  const character = o.character?.trim() || DEFAULT_CHARACTER;
  return [{ type: 'text', text: `${spec}\n\nคาแรกเตอร์ผู้เล่าของช่อง: ${character}`, cache_control: { type: 'ephemeral' } }];
}

const existingLine = (ep: Episode) =>
  ep.scripts.length ? ep.scripts.map((s) => `- ${s.name} · ฮุก: ${s.handoff.voice[0] ?? ''}`).join('\n') : '(ยังไม่มี)';

const usageOf = (u: Anthropic.Beta.BetaUsage): Usage => ({
  input: u.input_tokens,
  output: u.output_tokens,
  cacheRead: u.cache_read_input_tokens ?? 0,
  cacheWrite: u.cache_creation_input_tokens ?? 0,
});

/** ดึง JSON ก้อนแรกจากคำตอบ (เผื่อมีข้อความหรือ ``` ครอบ) */
export function parseIdeas(text: string): { topic: string | null; ideas: Omit<Idea, 'id' | 'script'>[] } {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('AI ไม่ได้ส่งรายการเรื่องกลับมา');
  const j = JSON.parse(text.slice(a, b + 1)) as { topic?: unknown; ideas?: unknown };
  const ideas = (Array.isArray(j.ideas) ? j.ideas : [])
    .map((x) => x as Record<string, unknown>)
    .filter((x) => typeof x.title === 'string' && x.title.trim())
    .map((x) => ({ title: String(x.title).trim(), type: String(x.type ?? 'สาระ').trim(), summary: String(x.summary ?? '').trim() }));
  if (ideas.length === 0) throw new Error('AI ไม่ได้ส่งรายการเรื่องกลับมา');
  return { topic: typeof j.topic === 'string' && j.topic.trim() ? j.topic.trim() : null, ideas };
}

/** จังหวะที่ 1: หัวเรื่อง + เรื่องย่อสั้นมาก */
export async function listIdeas(o: IdeaOptions): Promise<IdeaResult> {
  const ep = o.episode;
  const client = new Anthropic({ apiKey: o.apiKey });
  const task = [
    `งานนี้รันในโปรแกรม ไม่ใช่แชต ยังไม่ต้องแต่งบท ให้เสนอ "เรื่อง" ที่ทำ Short ได้จากข้อมูลของตอนข้างบนเท่านั้น`,
    o.count ? `เสนอ ${o.count} เรื่อง` : `เสนอจำนวนเรื่องตามที่เนื้อหารองรับจริง (ปกติ 5–10 เรื่อง) เรียงจากน่าสนใจที่สุด`,
    o.types?.length ? `ใช้เฉพาะประเภท: ${o.types.join(' · ')}` : '',
    o.note ? `คำสั่งเพิ่มเติมจากผู้ใช้: ${o.note}` : '',
    `ห้ามซ้ำกับเรื่องที่มีแล้ว:\n${existingLine(ep)}${ep.ideas.length ? `\n${ep.ideas.map((i) => `- ${i.title}`).join('\n')}` : ''}`,
    `ตอบเป็น JSON อย่างเดียว ไม่มีข้อความอื่น รูปแบบ:`,
    `{"topic":"ชื่อหัวข้อของตอนสำหรับการ์ดมุมบน ไม่เกิน 14 ตัวอักษร","ideas":[{"title":"หัวเรื่อง ไม่เกิน 40 ตัวอักษร","type":"ประเภท","summary":"เรื่องย่อหนึ่งประโยค ไม่เกิน 90 ตัวอักษร บอกคำถามและคำตอบ"}]}`,
  ];
  const msg = await client.beta.messages.create(
    {
      model: IDEA_MODEL,
      max_tokens: 4000,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: system(o),
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: await buildSources(ep, o.index), cache_control: { type: 'ephemeral' } },
            { type: 'text', text: task.filter(Boolean).join('\n') },
          ],
        },
      ],
    },
    { signal: o.signal },
  );
  if (msg.stop_reason === 'refusal') throw new Error('AI ปฏิเสธการหาเรื่องจากข้อมูลนี้');
  const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  return { ...parseIdeas(text), usage: usageOf(msg.usage) };
}

/** แยกบล็อก === รหัส-S# === … === END === และเรียงเลข S ใหม่ให้ต่อจาก nextS เสมอ */
export function splitBlocks(text: string, code: string, nextS: number): { shorts: WrittenShort[]; notes: string } {
  const re = /===\s*(\S+-S\d+)\s*===[\s\S]*?===\s*END\s*===/g;
  const shorts: WrittenShort[] = [];
  let s = nextS;
  for (const m of text.matchAll(re)) {
    const id = `${code}-S${s++}`;
    let block = m[0].replace(m[1], id).replace(/\r\n/g, '\n').trim();
    const type = (/^ประเภท:\s*(.+)$/m.exec(block)?.[1].trim().split(/\s|\//)[0] || 'สาระ').replace(/[\\/:*?"<>|]/g, '');
    const name = `${id}_${type}`;
    block = block.replace(/^ไฟล์เสียง:.*$/m, `ไฟล์เสียง: ShortForge\\voice\\${name}.wav`);
    shorts.push({ id, type, name, text: block + '\n', handoff: parseHandoff(block) });
  }
  const notes = text.replace(re, '').trim();
  return { shorts, notes };
}

/** จังหวะที่ 2: แต่งบทเต็มของเรื่องที่เลือก */
export async function writeShorts(o: WriteOptions): Promise<WriteResult> {
  const ep = o.episode;
  if (o.ideas.length === 0) throw new Error('ยังไม่ได้เลือกเรื่อง');
  const client = new Anthropic({ apiKey: o.apiKey });
  const task = [
    `งานนี้รันในโปรแกรม ไม่ใช่แชต ไม่มีเครื่องมืออ่านหรือเขียนไฟล์ และไม่มีใครตอบระหว่างทาง โปรแกรมจะบันทึกไฟล์ให้เอง จึงข้ามส่วนของกฎที่พูดถึงเครื่องมือ การบันทึกไฟล์ และตารางสรุปในแชต`,
    `แต่งบท Short เต็มตามกฎ ${o.ideas.length} เรื่องต่อไปนี้ เรียงตามลำดับ เรื่องละหนึ่งบล็อกส่งต่อ:`,
    ...o.ideas.map((i, k) => `${k + 1}. [${i.type}] ${i.title} — ${i.summary}`),
    ``,
    `ตอบด้วยบล็อกส่งต่อต่อกันเท่านั้น ตั้งแต่ === ${ep.code}-S# === ถึง === END === ไม่ต้องมีเครื่องหมายโค้ดบล็อก`,
    `ถ้าเรื่องไหนแต่งไม่ได้เพราะข้อมูลไม่พอ ให้ข้าม แล้วบอกเหตุผลไม่เกิน 2 บรรทัดหลังบล็อกสุดท้าย`,
    `- เลข S เริ่มที่ S${ep.nextS} และเรียงต่อกัน`,
    `- ไฟล์เสียง: ShortForge\\voice\\${ep.code}-S#_ประเภท.wav`,
    `- timecode ใน [ภาพ] ใช้เวลาจริงของคลิปไฟนอลจากข้อมูลข้างบน (Cue sheet, ซับ .srt หรือรายการช็อต) ถ้าไม่มีเวลากำกับ ให้ประมาณจากลำดับเนื้อหาเทียบกับความยาวคลิป และเลือกช่วงให้ตรงขอบช็อตในรายการช็อต`,
    `- ทุกย่อหน้าใน [ภาพ] ต้องมีช่วงเวลา m:ss.ss–m:ss.ss อย่างน้อยหนึ่งช่วง รวมกันยาวพอกับเสียงพากย์ของย่อหน้านั้น`,
    o.note ? `- คำสั่งเพิ่มเติมจากผู้ใช้: ${o.note}` : '',
    ``,
    `Short เดิมของตอนนี้ (ห้ามซ้ำคำถาม ฮุก หรือช่วงภาพหลัก):`,
    existingLine(ep),
  ];
  const stream = client.beta.messages.stream(
    {
      model: o.model,
      max_tokens: 64000,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'high' },
      // ถ้าโมเดลหลักปฏิเสธ ให้ API ส่งต่อให้โมเดลสำรองในคำขอเดียวกัน
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: system(o),
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: await buildSources(ep, o.index), cache_control: { type: 'ephemeral' } },
            { type: 'text', text: task.filter((l, i) => l !== '' || i > 0).join('\n') },
          ],
        },
      ],
    },
    { signal: o.signal },
  );
  let text = '';
  stream.on('text', (delta) => {
    text += delta;
    o.onProgress?.({ chars: text.length, blocks: (text.match(/===\s*END\s*===/g) ?? []).length });
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new Error('AI ปฏิเสธการแต่งบทนี้ ลองเลือกเรื่องอื่น');
  const full = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  const { shorts, notes } = splitBlocks(full || text, ep.code, ep.nextS);
  if (shorts.length === 0) throw new Error(`AI ไม่ได้ส่งบล็อกส่งต่อกลับมา${msg.stop_reason === 'max_tokens' ? ' (ยาวเกินขีดจำกัด)' : ''}`);
  return { shorts, notes, stopReason: msg.stop_reason, usage: usageOf(msg.usage) };
}
