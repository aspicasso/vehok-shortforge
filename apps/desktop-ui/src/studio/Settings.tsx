/** หน้าตั้งค่า: แพ็กเกจ · ช่อง (ชุดกราฟิก โลโก้ คาแรกเตอร์) · API key · เครื่องนี้ · เกี่ยวกับ */
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { Check, Coins, Crop, FolderOpen, Gauge, Loader2, Lock, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Modal, Panel, SectionLabel } from '../components/ui';
import { cx } from '../lib/format';
import { baseName, fileUrl, type Channel, type PlanId, type SettingsView, type SystemInfo } from './api';
import { api, INPUT, ProTag, Row, type Guard } from './parts';

type Tab = 'plan' | 'channel' | 'keys' | 'system' | 'about';
const TABS: [Tab, string][] = [
  ['channel', 'ช่อง'],
  ['plan', 'แพ็กเกจ'],
  ['keys', 'API key'],
  ['system', 'เครื่องนี้'],
  ['about', 'เกี่ยวกับ'],
];

export function SettingsModal({ cfg, episodeDir, onClose, reload, guard }: { cfg: SettingsView; episodeDir?: string; onClose: () => void; reload: () => Promise<void>; guard: Guard }) {
  const [tab, setTab] = useState<Tab>('channel');
  return (
    <Modal title="ตั้งค่า" onClose={onClose} wide>
      <div className="mb-5 flex gap-1 rounded-lg border border-white/10 bg-ink-900 p-1">
        {TABS.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cx('flex-1 rounded-md px-3 py-1.5 text-[13px]', tab === k ? 'bg-white/10 font-semibold text-white' : 'text-slate-400 hover:text-white')}>
            {l}
          </button>
        ))}
      </div>
      {tab === 'plan' && <PlanTab cfg={cfg} reload={reload} guard={guard} />}
      {tab === 'channel' && <ChannelTab cfg={cfg} reload={reload} guard={guard} />}
      {tab === 'keys' && <KeysTab cfg={cfg} reload={reload} guard={guard} />}
      {tab === 'system' && <SystemTab cfg={cfg} episodeDir={episodeDir} reload={reload} guard={guard} />}
      {tab === 'about' && <AboutTab cfg={cfg} />}
    </Modal>
  );
}

interface TabProps {
  cfg: SettingsView;
  reload: () => Promise<void>;
  guard: Guard;
}

// ---------------- แพ็กเกจ ----------------

function PlanTab({ cfg, reload, guard }: TabProps) {
  const use = async (plan: PlanId) => {
    await guard(() => api!.setSettings({ plan }));
    await reload();
  };
  const yes = (b: boolean) => (b ? <Check className="size-4 text-emerald-300" /> : <Lock className="size-3.5 text-slate-600" />);
  const c = cfg.credits;
  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        {(Object.keys(cfg.plans) as PlanId[]).map((id) => {
          const p = cfg.plans[id];
          const on = cfg.plan.id === id;
          const feats: [string, boolean | string][] = [
            ['เครดิตแต่งบทเต็ม', `${p.monthlyCredits} / เดือน`],
            ['จำนวนช่อง', `${p.channels} ช่อง`],
            ['โมเดลแต่งบท', p.models.map((m) => cfg.modelLabel[m].split(' ')[0]).join(' · ')],
            ['สูตรแต่ง', `${cfg.formulas.filter((f) => id === 'pro' || f.minPlan === 'basic').length} จาก ${cfg.formulas.length} ประเภท`],
            ['คำสั่งเพิ่มเติมตอนหาเรื่อง', p.customNote],
            ['แก้คาแรกเตอร์ · ใช้ไฟล์กฎของตัวเอง', p.customCharacter],
            ['เสียง ElevenLabs', p.elevenlabs],
            ['เปิด-ปิด ซับ การ์ด โลโก้', p.renderToggles],
          ];
          return (
            <Panel key={id} className={cx('p-5', on && 'border-brand/60')}>
              <div className="flex items-baseline justify-between">
                <div className="text-lg font-bold text-white">{p.name}</div>
                <div className="text-sm text-slate-300">
                  <span className="text-xl font-bold text-brand">{p.priceThb.toLocaleString()}</span> บาท/เดือน
                </div>
              </div>
              <ul className="my-4 space-y-1.5 text-[13px]">
                {feats.map(([label, v]) => (
                  <li key={label} className="flex items-center justify-between gap-3">
                    <span className={cx(v === false ? 'text-slate-500' : 'text-slate-300')}>{label}</span>
                    {typeof v === 'string' ? <span className="text-slate-100">{v}</span> : yes(v)}
                  </li>
                ))}
              </ul>
              <Button className="w-full" variant={on ? 'secondary' : 'primary'} disabled={on} onClick={() => use(id)}>
                {on ? 'ใช้อยู่' : `สลับเป็น ${p.name} (ทดสอบ)`}
              </Button>
            </Panel>
          );
        })}
      </div>
      <p className="text-xs text-slate-500">
        เพิ่มช่อง: ช่องละ {cfg.extraChannelThb} บาท/เดือน · แต่งบทเต็มหักเรื่องละ {cfg.creditCost['claude-sonnet-5-5']} เครดิต (Sonnet) หรือ {cfg.creditCost['claude-opus-5-5']} เครดิต (Opus) · หาเรื่องแบบย่อไม่หักเครดิต
      </p>
      <p className="rounded-lg border border-white/8 bg-ink-900 px-3 py-2 text-xs text-slate-400">
        รุ่นทดสอบ: ยังไม่มีระบบจ่ายเงิน แพ็กเกจสลับเองได้ และเครดิตนับในเครื่องนี้เท่านั้น ราคาเป็นตัวเลขเสนอ
      </p>
      <div>
        <SectionLabel hint={`เดือน ${c.month}`}>
          <span className="inline-flex items-center gap-1.5">
            <Coins className="size-4 text-brand" /> เครดิต: ใช้ {c.used} เหลือ {c.remaining} จาก {c.total}
          </span>
        </SectionLabel>
        <Panel>
          {c.log.length === 0 && <div className="px-4 py-4 text-center text-xs text-slate-500">ยังไม่มีรายการ</div>}
          {c.log.map((l) => (
            <div key={l.at} className="flex items-center gap-3 border-b border-white/6 px-4 py-2 text-xs last:border-0">
              <span className="w-32 shrink-0 text-slate-500">{new Date(l.at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })}</span>
              <span className="min-w-0 flex-1 truncate text-slate-200">{l.item}</span>
              <span className="text-slate-500">{l.model.includes('opus') ? 'Opus' : 'Sonnet'}</span>
              <span className="w-10 text-right font-semibold text-brand">−{l.cost}</span>
            </div>
          ))}
        </Panel>
      </div>
    </div>
  );
}

// ---------------- ช่อง ----------------

const TEMPLATES: { name: string; from: string; to: string; glow: string }[] = [
  { name: 'กรมท่า', from: '#0b1630', to: '#03060d', glow: '#1e4fd0' },
  { name: 'ดำล้วน', from: '#101010', to: '#000000', glow: '#3a3a3a' },
  { name: 'เขียวเข้ม', from: '#06261f', to: '#020a08', glow: '#17a36b' },
  { name: 'ม่วงเข้ม', from: '#1c0f33', to: '#06030d', glow: '#7b3fe0' },
  { name: 'แดงเข้ม', from: '#2b0b0f', to: '#0a0203', glow: '#d03a3a' },
];

function paintTemplate(c: HTMLCanvasElement, t: (typeof TEMPLATES)[number]) {
  const g = c.getContext('2d')!;
  const { width: w, height: h } = c;
  const lin = g.createLinearGradient(0, 0, 0, h);
  lin.addColorStop(0, t.from);
  lin.addColorStop(1, t.to);
  g.fillStyle = lin;
  g.fillRect(0, 0, w, h);
  const rad = g.createRadialGradient(w * 0.8, h * 0.06, 0, w * 0.8, h * 0.06, w * 0.9);
  rad.addColorStop(0, `${t.glow}66`);
  rad.addColorStop(1, `${t.glow}00`);
  g.fillStyle = rad;
  g.fillRect(0, 0, w, h);
}

function ChannelTab({ cfg, reload, guard }: TabProps) {
  const s = cfg.settings;
  const ch = cfg.channel;
  const pro = cfg.plan.customCharacter;
  const full = s.channels.length >= cfg.plan.channels;
  const [name, setName] = useState(ch.name);
  const [character, setCharacter] = useState(ch.character);
  const [cropping, setCropping] = useState<string | null>(null);
  useEffect(() => {
    setName(ch.name);
    setCharacter(ch.character);
  }, [ch.id, ch.name, ch.character]);

  const set = async (patch: Partial<Omit<Channel, 'id'>>) => {
    await guard(() => api!.setChannel(ch.id, patch));
    await reload();
  };
  const act = async (fn: () => Promise<unknown>) => {
    await guard(fn);
    await reload();
  };
  const pickAssets = async () => {
    const d = await api!.pickFolder('เลือกโฟลเดอร์ชุดกราฟิกของช่อง (ภาพพื้นหลัง โลโก้ ฟอนต์)');
    if (d) await set({ assetsDir: d });
  };
  const upload = async (key: 'background' | 'specFile', title: string, ext: string[]) => {
    const f = await api!.pickFile(title, ext);
    if (f) await set({ [key]: f });
  };
  const useTemplate = async (t: (typeof TEMPLATES)[number]) => {
    const c = document.createElement('canvas');
    c.width = 1080;
    c.height = 1920;
    paintTemplate(c, t);
    const file = await guard(() => api!.saveImage('background', c.toDataURL('image/jpeg', 0.92)));
    if (file) await set({ background: file });
  };
  const pickLogoSource = async () => {
    const f = await api!.pickFile('เลือกรูปที่จะตัดเป็นโลโก้วงกลม', ['png', 'jpg', 'jpeg', 'webp']);
    if (f) setCropping(f);
  };

  const bgChoices = [...new Set([cfg.resolved.background, ...cfg.found.backgrounds].filter(Boolean))];
  const logoChoices = [...new Set([cfg.resolved.logo, ...cfg.found.logos].filter(Boolean))];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {s.channels.map((c) => (
          <button key={c.id} type="button" onClick={() => act(() => api!.setSettings({ activeChannel: c.id }))} className={cx('h-9 rounded-lg border px-4 text-sm', c.id === ch.id ? 'border-brand bg-brand/15 text-brand' : 'border-white/10 bg-ink-900 text-slate-300')}>
            {c.name}
          </button>
        ))}
        <Button size="sm" variant="ghost" disabled={full} onClick={() => act(() => api!.addChannel(''))} title={full ? `แพ็กเกจ ${cfg.plan.name} มีได้ ${cfg.plan.channels} ช่อง` : undefined}>
          {full ? <Lock className="size-3.5" /> : <Plus className="size-4" />} เพิ่มช่อง{full && ` · +${cfg.extraChannelThb} บาท/เดือน`}
        </Button>
        {s.channels.length > 1 && (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => act(() => api!.removeChannel(ch.id))}>
            <Trash2 className="size-4" /> ลบช่องนี้
          </Button>
        )}
      </div>

      <section className="grid gap-4 md:grid-cols-[1fr_2fr]">
        <div>
          <SectionLabel>ชื่อช่อง</SectionLabel>
          <div className="flex gap-2">
            <input value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} className={INPUT} />
            <Button disabled={!name.trim() || name.trim() === ch.name} onClick={() => set({ name })}>
              บันทึก
            </Button>
          </div>
        </div>
        <div>
          <SectionLabel hint={ch.assetsDir ? `พบ พื้นหลัง ${cfg.found.backgrounds.length} · โลโก้ ${cfg.found.logos.length} · ฟอนต์ ${cfg.found.fonts}` : 'เลือกครั้งเดียว โปรแกรมสแกนหาให้เอง'}>โฟลเดอร์ชุดกราฟิก</SectionLabel>
          <div className="flex gap-2">
            <div className={cx(INPUT, 'flex items-center truncate', !ch.assetsDir && 'text-slate-500')}>{ch.assetsDir || 'ยังไม่ได้เลือก'}</div>
            <Button onClick={pickAssets}>
              <FolderOpen className="size-4" /> เลือก
            </Button>
          </div>
        </div>
      </section>

      <section>
        <SectionLabel hint={baseName(cfg.resolved.background) || 'ยังไม่ได้เลือก'}>ภาพพื้นหลัง (1080×1920)</SectionLabel>
        <div className="flex flex-wrap gap-3">
          {bgChoices.map((p) => (
            <Thumb key={p} on={p === cfg.resolved.background} label={baseName(p)} onClick={() => set({ background: p })}>
              <img src={fileUrl(p)} alt="" className="size-full object-cover" />
            </Thumb>
          ))}
          {TEMPLATES.map((t) => (
            <Thumb key={t.name} on={false} label={`เทมเพลต ${t.name}`} onClick={() => useTemplate(t)}>
              <TemplatePreview t={t} />
            </Thumb>
          ))}
          <button type="button" onClick={() => upload('background', 'ภาพพื้นหลัง 1080×1920', ['jpg', 'jpeg', 'png'])} className="grid h-32 w-[72px] place-items-center rounded-lg border border-dashed border-white/15 text-center text-[11px] text-slate-400 hover:text-white">
            <span>
              <Plus className="mx-auto mb-1 size-4" />
              อัปโหลด
            </span>
          </button>
        </div>
      </section>

      <section>
        <SectionLabel hint={baseName(cfg.resolved.logo) || 'ไม่ใส่โลโก้'}>โลโก้ (มุมขวาบน)</SectionLabel>
        <div className="flex flex-wrap items-center gap-3">
          {logoChoices.map((p) => (
            <button key={p} type="button" onClick={() => set({ logo: p })} title={baseName(p)} className={cx('size-16 overflow-hidden rounded-full border-2 bg-[repeating-conic-gradient(#1b2030_0_25%,#11151f_0_50%)] bg-[length:12px_12px]', p === cfg.resolved.logo ? 'border-brand' : 'border-white/10')}>
              <img src={fileUrl(p)} alt="" className="size-full object-contain" />
            </button>
          ))}
          <Button onClick={pickLogoSource}>
            <Crop className="size-4" /> ตัดรูปเป็นโลโก้วงกลม
          </Button>
          {cfg.resolved.logo && (
            <Button variant="ghost" onClick={() => setCropping(cfg.resolved.logo)}>
              ตัดโลโก้ที่ใช้อยู่ใหม่
            </Button>
          )}
        </div>
        {cropping && (
          <LogoCropper
            source={cropping}
            guard={guard}
            onCancel={() => setCropping(null)}
            onSaved={async (file) => {
              setCropping(null);
              await set({ logo: file });
            }}
          />
        )}
      </section>

      <section>
        <SectionLabel hint={pro ? 'เว้นว่าง = ค่าเริ่มต้น' : <ProTag />}>คาแรกเตอร์ผู้เล่าของช่อง</SectionLabel>
        <textarea value={pro ? character : ''} onChange={(e) => setCharacter(e.target.value.slice(0, 600))} disabled={!pro} rows={3} placeholder={cfg.defaultCharacter} className={cx(INPUT, 'h-auto py-2')} />
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500">{pro ? 'บอกน้ำเสียง คำเรียกผู้ชม และสิ่งที่ห้ามพูด AI จะแต่งทุกเรื่องตามนี้' : 'แพ็กเกจ Basic ใช้คาแรกเตอร์เริ่มต้นด้านบน แก้เองได้ในแพ็กเกจ Pro'}</p>
          {pro && (
            <Button size="sm" disabled={character === ch.character} onClick={() => set({ character })}>
              บันทึก
            </Button>
          )}
        </div>
      </section>

      <section>
        <SectionLabel hint={pro ? undefined : <ProTag />}>สูตรแต่งของช่อง</SectionLabel>
        <Panel>
          <Row
            ok
            label="ที่ใช้อยู่"
            value={cfg.resolved.spec ? `ไฟล์กฎของช่อง: ${baseName(cfg.resolved.spec)}` : 'สูตรมาตรฐานของโปรแกรม (HCBR)'}
            action={
              pro ? (
                <div className="flex gap-1">
                  {ch.specFile && (
                    <Button size="sm" variant="ghost" onClick={() => set({ specFile: '' })}>
                      ล้าง
                    </Button>
                  )}
                  <Button size="sm" onClick={() => upload('specFile', 'ไฟล์กฎการแต่งของช่อง', ['txt', 'md'])}>
                    เลือกไฟล์กฎ
                  </Button>
                </div>
              ) : undefined
            }
          />
        </Panel>
      </section>
    </div>
  );
}

function Thumb({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} title={label} className={cx('relative h-32 w-[72px] overflow-hidden rounded-lg border-2', on ? 'border-brand' : 'border-white/10 hover:border-white/30')}>
      {children}
      {on && <Check className="absolute top-1 right-1 size-4 rounded-full bg-brand p-0.5 text-black" />}
      <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 py-0.5 text-[10px] text-slate-200">{label}</span>
    </button>
  );
}

function TemplatePreview({ t }: { t: (typeof TEMPLATES)[number] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) paintTemplate(ref.current, t);
  }, [t]);
  return <canvas ref={ref} width={72} height={128} className="size-full" />;
}

/** ตัดรูปเป็นวงกลม: ลากเพื่อเลื่อน เลื่อนแถบเพื่อซูม แล้วบันทึกเป็น PNG 512×512 พื้นโปร่งใส */
function LogoCropper({ source, guard, onCancel, onSaved }: { source: string; guard: Guard; onCancel: () => void; onSaved: (file: string) => void }) {
  const VIEW = 280;
  const OUT = 512;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let alive = true;
    void guard(() => api!.readImage(source)).then((url) => {
      if (!url || !alive) return;
      const im = new Image();
      im.onload = () => alive && setImg(im);
      im.src = url;
    });
    setZoom(1);
    setPos({ x: 0, y: 0 });
    return () => {
      alive = false;
    };
  }, [source, guard]);

  const draw = useCallback(
    (c: HTMLCanvasElement, size: number, mask: boolean) => {
      if (!img) return;
      const g = c.getContext('2d')!;
      g.clearRect(0, 0, size, size);
      g.save();
      g.beginPath();
      g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      if (mask) g.clip();
      // ซูม 1 = ด้านสั้นของรูปพอดีวงกลม
      const k = (size / Math.min(img.width, img.height)) * zoom;
      const w = img.width * k;
      const h = img.height * k;
      g.drawImage(img, (size - w) / 2 + (pos.x * size) / VIEW, (size - h) / 2 + (pos.y * size) / VIEW, w, h);
      g.restore();
    },
    [img, zoom, pos],
  );

  useEffect(() => {
    if (canvas.current) draw(canvas.current, VIEW, true);
  }, [draw]);

  const move = (e: PointerEvent) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    drag.current = { x: e.clientX, y: e.clientY };
    setPos((p) => ({ x: p.x + dx, y: p.y + dy }));
  };
  const save = async () => {
    const c = document.createElement('canvas');
    c.width = OUT;
    c.height = OUT;
    draw(c, OUT, true);
    const file = await guard(() => api!.saveImage('logo', c.toDataURL('image/png')));
    if (file) onSaved(file);
  };

  return (
    <Panel className="mt-4 flex flex-wrap items-center gap-6 p-5">
      <canvas
        ref={canvas}
        width={VIEW}
        height={VIEW}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        className="cursor-grab touch-none rounded-full bg-[repeating-conic-gradient(#1b2030_0_25%,#11151f_0_50%)] bg-[length:16px_16px] ring-2 ring-brand active:cursor-grabbing"
        style={{ width: VIEW, height: VIEW }}
      />
      <div className="min-w-56 flex-1">
        <div className="text-sm font-semibold text-slate-100">ตัดโลโก้เป็นวงกลม</div>
        <p className="mt-1 text-xs text-slate-400">ลากรูปเพื่อจัดตำแหน่ง แล้วเลื่อนแถบเพื่อซูม ส่วนนอกวงกลมจะโปร่งใส</p>
        <p className="mt-1 truncate text-xs text-slate-500">{baseName(source)}</p>
        <label className="mt-4 flex items-center gap-3 text-xs text-slate-400">
          ซูม
          <input type="range" min={0.5} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="flex-1 accent-[#ffd400]" />
          <span className="w-10 text-right text-slate-200">{zoom.toFixed(2)}×</span>
        </label>
        <div className="mt-4 flex gap-2">
          <Button variant="primary" onClick={save} disabled={!img}>
            บันทึกเป็น PNG และใช้เป็นโลโก้
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            ยกเลิก
          </Button>
        </div>
      </div>
    </Panel>
  );
}

// ---------------- API key ----------------

function KeysTab({ cfg, reload, guard }: TabProps) {
  return (
    <div>
      <SectionLabel hint={cfg.encryption ? 'เข้ารหัสเก็บในเครื่องนี้ ไม่แสดงกลับ' : 'เครื่องนี้เข้ารหัสไม่ได้'}>API key ของคุณเอง</SectionLabel>
      <KeyRow name="claude" label="Claude (หาเรื่อง · แต่งบท)" set={cfg.keys.claude} hint="สร้าง key ที่ platform.claude.com" reload={reload} guard={guard} />
      <KeyRow name="google" label="Google Cloud (เสียงพากย์)" set={cfg.keys.google} hint="ต้องเป็น key ที่ขึ้นต้น AIza" reload={reload} guard={guard} />
      <KeyRow name="elevenlabs" label="ElevenLabs (เสียงพากย์)" set={cfg.keys.elevenlabs} hint={cfg.plan.elevenlabs ? 'ไม่บังคับ' : 'ใช้ได้ในแพ็กเกจ Pro'} reload={reload} guard={guard} />
      <div className="mt-4 rounded-lg border border-white/8 bg-ink-900 px-4 py-3 text-xs leading-relaxed text-slate-400">
        <div className="mb-1 font-semibold text-slate-200">วิธีสร้าง key ของ Google Cloud Text-to-Speech</div>
        1. เปิด console.cloud.google.com เลือกโปรเจกต์ แล้วเปิดใช้ "Cloud Text-to-Speech API"
        <br />
        2. ไปที่ APIs &amp; Services → Credentials → Create credentials → API key
        <br />
        3. อย่าติ๊ก "Authenticate API calls through a service account" (key แบบนั้นขึ้นต้น AQ. และใช้กับเสียงพากย์ไม่ได้)
        <br />
        4. ค่าเสียงคิดกับบัญชี Google ของคุณโดยตรง โปรแกรมไม่ได้เก็บค่าเสียง
      </div>
    </div>
  );
}

function KeyRow({ name, label, set, hint, reload, guard }: { name: 'claude' | 'google' | 'elevenlabs'; label: string; set: boolean; hint: string; reload: () => Promise<void>; guard: Guard }) {
  const [value, setValue] = useState('');
  const save = async (v: string) => {
    await guard(() => api!.setSecret(name, v));
    setValue('');
    await reload();
  };
  const wrongGoogle = name === 'google' && /^AQ\./.test(value.trim());
  return (
    <div className="mb-3">
      <div className="flex items-center gap-3">
        <div className="w-52 shrink-0">
          <div className="text-[13px] text-slate-200">{label}</div>
          <div className="text-[11px] text-slate-500">{hint}</div>
        </div>
        <input
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={set ? 'ตั้งไว้แล้ว · พิมพ์เพื่อเปลี่ยน' : 'วาง key ที่นี่'}
          autoComplete="off"
          spellCheck={false}
          className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-ink-900 px-3 font-mono text-xs text-white placeholder:font-sans placeholder:text-slate-500"
        />
        <Button size="sm" variant="primary" disabled={!value.trim() || wrongGoogle} onClick={() => save(value)}>
          บันทึก
        </Button>
        {set && (
          <Button size="sm" variant="ghost" onClick={() => save('')}>
            ลบ
          </Button>
        )}
        {set ? <Badge tone="green">ตั้งแล้ว</Badge> : <Badge>ยังไม่ตั้ง</Badge>}
      </div>
      {wrongGoogle && <p className="mt-1 pl-[13.75rem] text-xs text-red-300">key ที่ขึ้นต้น AQ. ใช้กับ Text-to-Speech ไม่ได้ ต้องเป็น API key แบบมาตรฐานที่ขึ้นต้น AIza</p>}
    </div>
  );
}

// ---------------- เครื่องนี้ ----------------

function SystemTab({ cfg, episodeDir, reload, guard }: TabProps & { episodeDir?: string }) {
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [netState, setNetState] = useState<{ mbps: number; latencyMs: number } | 'testing' | null>(null);
  useEffect(() => {
    void guard(() => api!.systemInfo(episodeDir)).then((i) => setInfo(i ?? null));
  }, [guard, episodeDir]);

  const testNet = async () => {
    setNetState('testing');
    setNetState((await guard(() => api!.netSpeed())) ?? null);
  };
  const pickFfmpeg = async () => {
    const f = await api!.pickFile('ffmpeg.exe', ['exe']);
    if (f) {
      await guard(() => api!.setSettings({ ffmpeg: f }));
      await reload();
    }
  };
  const gb = (n: number | null) => (n === null ? 'ไม่ทราบ' : `ว่าง ${n.toFixed(0)} GB`);
  const ready = info && info.ready && cfg.ffmpegOk;

  return (
    <div className="space-y-5">
      {info ? (
        <div className={cx('rounded-lg border px-4 py-3 text-sm', ready ? 'border-emerald-400/30 bg-emerald-400/8 text-emerald-200' : 'border-amber-400/30 bg-amber-400/8 text-amber-200')}>
          {ready ? 'เครื่องนี้พร้อมใช้งาน' : ['เครื่องนี้ใช้งานได้ แต่มีข้อควรรู้:', ...(cfg.ffmpegOk ? [] : ['ยังไม่พบ FFmpeg']), ...info.issues].join(' · ').replace(': ·', ':')}
        </div>
      ) : (
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Loader2 className="size-4 animate-spin" /> กำลังตรวจเครื่อง…
        </div>
      )}
      {info && (
        <Panel>
          <Row ok label="ระบบ" value={info.os} />
          <Row ok={info.cores >= 4} label="ซีพียู" value={`${info.cpu} · ${info.cores} คอร์`} />
          <Row ok={info.ramGb >= 7.5} label="แรม" value={`${info.ramGb.toFixed(0)} GB`} />
          <Row ok={!!info.gpu} label="การ์ดจอ" value={`${info.gpu || 'ไม่ทราบ'} · ${info.nvenc ? 'เรนเดอร์ด้วยการ์ดจอได้ (NVENC)' : 'เรนเดอร์ด้วยซีพียู'}`} />
          <Row ok={(info.cacheFreeGb ?? 99) >= 5} label="ที่เก็บของโปรแกรม" value={gb(info.cacheFreeGb)} />
          {info.episodeFreeGb !== null && <Row ok={info.episodeFreeGb >= 2} label="ไดรฟ์ของตอน" value={gb(info.episodeFreeGb)} />}
          <Row
            ok={typeof netState === 'object' && netState !== null && netState.mbps >= 5}
            label="ความเร็วเน็ต"
            value={netState === 'testing' ? 'กำลังวัด…' : netState ? `ดาวน์โหลด ${netState.mbps.toFixed(0)} Mbps · ตอบสนอง ${netState.latencyMs} ms` : 'ยังไม่ได้วัด (โหลดไฟล์ทดสอบ 10 MB)'}
            action={
              <Button size="sm" onClick={testNet} disabled={netState === 'testing'}>
                <Gauge className="size-4" /> วัด
              </Button>
            }
          />
          <Row ok={cfg.ffmpegOk} label="FFmpeg" value={cfg.ffmpegOk ? `รุ่น ${cfg.ffmpegVersion} (${cfg.settings.ffmpeg || 'จาก PATH'})` : 'ไม่พบ ติดตั้ง FFmpeg หรือเลือก ffmpeg.exe'} action={<Button size="sm" onClick={pickFfmpeg}>เลือก</Button>} />
        </Panel>
      )}
    </div>
  );
}

// ---------------- เกี่ยวกับ ----------------

function AboutTab({ cfg }: { cfg: SettingsView }) {
  return (
    <Panel>
      <Row ok label="โปรแกรม" value="Vehok ShortForge Desktop" />
      <Row ok label="รุ่น" value={`${cfg.version}${cfg.packaged ? '' : ' (โหมดพัฒนา)'}`} />
      <Row ok label="ผู้พัฒนา" value="Vehok" />
      <Row ok label="โมเดล AI" value={`หาเรื่อง: ${cfg.modelLabel[cfg.ideaModel].split(' ')[0]} · แต่งบทเต็ม: ${cfg.modelLabel[cfg.writerModel].split(' ')[0]}`} />
      <Row
        ok
        label="Log"
        value={cfg.logDir}
        action={
          <Button size="sm" onClick={() => api!.openPath(cfg.logDir)}>
            เปิดโฟลเดอร์
          </Button>
        }
      />
    </Panel>
  );
}
