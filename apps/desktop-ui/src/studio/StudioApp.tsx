/**
 * ShortForge Desktop: 5 ขั้นตอนจริงบนไฟล์ในเครื่อง
 * 1 หาไฟล์ตอน → 2 AI แต่งบท Short → 3 เลือกเรื่อง → 4 เจนเสียง → 5 ตัดต่อ
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AudioLines,
  Check,
  CircleAlert,
  Clapperboard,
  FileText,
  FolderOpen,
  ListChecks,
  Loader2,
  PenLine,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react';
import { Badge, Button, Modal, Panel, ProgressBar, SectionLabel } from '../components/ui';
import { cx } from '../lib/format';
import {
  errText,
  fileUrl,
  type EpisodeView,
  type JobEvent,
  type RenderResult,
  type SettingsView,
  type ShortScript,
  type TtsVoice,
} from './api';

const api = window.shortforge;

type Step = 1 | 2 | 3 | 4 | 5;
const STEPS: { n: Step; title: string; icon: typeof FolderOpen }[] = [
  { n: 1, title: 'หาไฟล์ตอน', icon: FolderOpen },
  { n: 2, title: 'แต่งบท Short', icon: PenLine },
  { n: 3, title: 'เลือกเรื่อง', icon: ListChecks },
  { n: 4, title: 'เจนเสียง', icon: AudioLines },
  { n: 5, title: 'ตัดต่อ', icon: Clapperboard },
];
const TYPES = ['สาระ', 'ดราม่า', 'เตือนระวัง', 'แนะนำการซื้อ'];

const baseName = (p: string | null) => (p ? p.split(/[\\/]/).pop()! : '');
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} วิ`;

interface JobState {
  state: 'idle' | 'running' | 'done' | 'error';
  detail?: string;
  pct?: number;
  item?: string;
  message?: string;
}
const IDLE: JobState = { state: 'idle' };

export function StudioApp() {
  const [step, setStep] = useState<Step>(1);
  const [cfg, setCfg] = useState<SettingsView | null>(null);
  const [ep, setEp] = useState<EpisodeView | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [jobs, setJobs] = useState<Record<string, JobState>>({});
  const [error, setError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [renders, setRenders] = useState<RenderResult['results']>([]);

  const reloadCfg = useCallback(async () => setCfg((await api?.getSettings()) ?? null), []);

  useEffect(() => {
    if (!api) return;
    void reloadCfg();
    return api.onJob((e: JobEvent) =>
      setJobs((j) => {
        const prev = j[e.job] ?? IDLE;
        const next: JobState = { ...prev };
        if (e.state) next.state = e.state;
        if (e.state === 'running') Object.assign(next, { detail: undefined, pct: undefined, message: undefined });
        if (e.detail) next.detail = e.detail;
        if (e.pct !== undefined) next.pct = e.pct;
        if (e.item) next.item = e.item;
        if (e.message) next.message = e.message;
        return { ...j, [e.job]: next };
      }),
    );
  }, [reloadCfg]);

  const guard = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(errText(e));
      return undefined;
    }
  }, []);

  const openEpisode = useCallback(
    async (dir: string) => {
      const v = await guard(() => api!.scanEpisode(dir));
      if (v) {
        setEp(v);
        setSelected([]);
        setRenders([]);
      }
    },
    [guard],
  );

  useEffect(() => {
    if (cfg?.settings.lastEpisode && !ep) void openEpisode(cfg.settings.lastEpisode);
    // เปิดตอนล่าสุดครั้งเดียวตอนเริ่มโปรแกรม
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg?.settings.lastEpisode]);

  if (!api) {
    return (
      <div className="grid h-full place-items-center p-10 text-center text-slate-300">
        หน้านี้ต้องเปิดในโปรแกรม ShortForge Desktop (ไม่ใช่เบราว์เซอร์)
      </div>
    );
  }

  const busy = Object.values(jobs).some((j) => j.state === 'running');
  const setupMissing = cfg && (!cfg.ffmpegOk || !cfg.keys.claude || (!cfg.keys.google && !cfg.keys.elevenlabs) || !cfg.resolved.spec || !cfg.resolved.background);

  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col border-r border-white/8 bg-ink-900">
        <div className="px-5 pt-5 pb-4">
          <div className="text-[15px] font-bold text-white">
            Vehok <span className="text-brand">ShortForge</span>
          </div>
          <div className="text-[11px] text-slate-500">Desktop alpha {cfg?.version}</div>
        </div>
        {ep && (
          <div className="mx-3 mb-3 rounded-lg border border-white/8 bg-ink-850 px-3 py-2">
            <div className="text-[11px] text-slate-500">ตอนที่เปิดอยู่</div>
            <div className="truncate text-[13px] font-semibold text-slate-100" title={ep.dir}>
              {ep.title}
            </div>
          </div>
        )}
        <nav className="flex flex-col gap-0.5 px-2">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const disabled = s.n > 1 && !ep;
            return (
              <button
                key={s.n}
                type="button"
                disabled={disabled}
                onClick={() => setStep(s.n)}
                className={cx(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-left text-[13px] transition-colors disabled:opacity-35',
                  step === s.n ? 'bg-brand/12 text-brand' : 'text-slate-300 hover:bg-white/5',
                )}
              >
                <span className={cx('grid size-6 place-items-center rounded-md text-[11px] font-bold', step === s.n ? 'bg-brand text-black' : 'bg-white/8')}>{s.n}</span>
                <Icon className="size-4 opacity-70" />
                {s.title}
              </button>
            );
          })}
        </nav>
        <div className="mt-auto p-3">
          <Button className="w-full" onClick={() => setShowSettings(true)}>
            <Settings2 className="size-4" /> ตั้งค่า
            {setupMissing && <span className="size-2 rounded-full bg-red-400" />}
          </Button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-8 py-7">
          {error && (
            <div className="mb-5 flex items-start gap-3 rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
              <div className="min-w-0 flex-1 whitespace-pre-wrap">{error}</div>
              <button type="button" onClick={() => setError(null)} aria-label="ปิด">
                <X className="size-4" />
              </button>
            </div>
          )}
          {setupMissing && step === 1 && (
            <div className="mb-5 flex items-center gap-3 rounded-lg border border-brand/30 bg-brand/8 px-4 py-3 text-sm text-slate-200">
              <Settings2 className="size-4 text-brand" />
              <div className="flex-1">ยังตั้งค่าไม่ครบ (FFmpeg, API key, ไฟล์กฎห้องเขียนบท, ภาพพื้นหลัง)</div>
              <Button size="sm" variant="primary" onClick={() => setShowSettings(true)}>
                เปิดหน้าตั้งค่า
              </Button>
            </div>
          )}

          {step === 1 && <StepEpisode ep={ep} job={jobs.index ?? IDLE} busy={busy} onOpen={openEpisode} onIndex={() => guard(async () => setEp(await api.indexEpisode(ep!.dir)))} onNext={() => setStep(2)} />}
          {step === 2 && ep && <StepWrite ep={ep} job={jobs.writer ?? IDLE} busy={busy} guard={guard} onEpisode={setEp} onWritten={(names) => { setSelected(names); setStep(3); }} />}
          {step === 3 && ep && <StepSelect ep={ep} selected={selected} onSelected={setSelected} onNext={() => setStep(4)} />}
          {step === 4 && ep && cfg && <StepVoice ep={ep} cfg={cfg} selected={selected} job={jobs.tts ?? IDLE} busy={busy} guard={guard} onEpisode={setEp} reloadCfg={reloadCfg} onNext={() => setStep(5)} />}
          {step === 5 && ep && <StepRender ep={ep} selected={selected} job={jobs.render ?? IDLE} busy={busy} guard={guard} onEpisode={setEp} renders={renders} onRenders={setRenders} />}
        </div>
      </main>

      {showSettings && cfg && <SettingsModal cfg={cfg} onClose={() => setShowSettings(false)} reload={reloadCfg} guard={guard} />}
    </div>
  );
}

// ---------------- ชิ้นส่วนร่วม ----------------

function Header({ n, title, sub, right }: { n: number; title: string; sub: string; right?: ReactNode }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <div>
        <div className="text-xs font-semibold text-brand">ขั้นที่ {n}</div>
        <h1 className="text-xl font-bold text-white">{title}</h1>
        <p className="mt-1 text-sm text-slate-400">{sub}</p>
      </div>
      {right}
    </div>
  );
}

function JobBar({ job, label, onCancel }: { job: JobState; label: string; onCancel?: () => void }) {
  if (job.state === 'idle') return null;
  return (
    <Panel className="mb-5 px-4 py-3">
      <div className="flex items-center gap-3 text-sm">
        {job.state === 'running' && <Loader2 className="size-4 animate-spin text-brand" />}
        {job.state === 'done' && <Check className="size-4 text-emerald-300" />}
        {job.state === 'error' && <CircleAlert className="size-4 text-red-300" />}
        <div className="min-w-0 flex-1">
          <div className="font-medium text-slate-100">
            {label}
            {job.state === 'done' && ' เสร็จแล้ว'}
            {job.state === 'error' && ' ไม่สำเร็จ'}
          </div>
          {job.detail && job.state === 'running' && <div className="truncate text-xs text-slate-400">{job.detail}</div>}
        </div>
        {job.state === 'running' && onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            ยกเลิก
          </Button>
        )}
      </div>
      {job.state === 'running' && job.pct !== undefined && <ProgressBar value={job.pct} className="mt-2" />}
    </Panel>
  );
}

function Row({ ok, label, value, action }: { ok: boolean; label: string; value: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-b border-white/6 px-4 py-2.5 last:border-0">
      {ok ? <Check className="size-4 shrink-0 text-emerald-300" /> : <CircleAlert className="size-4 shrink-0 text-slate-500" />}
      <div className="w-36 shrink-0 text-[13px] text-slate-400">{label}</div>
      <div className="min-w-0 flex-1 truncate text-[13px] text-slate-100">{value}</div>
      {action}
    </div>
  );
}

// ---------------- 1 หาไฟล์ตอน ----------------

function StepEpisode({ ep, job, busy, onOpen, onIndex, onNext }: { ep: EpisodeView | null; job: JobState; busy: boolean; onOpen: (d: string) => void; onIndex: () => void; onNext: () => void }) {
  const pick = async () => {
    const d = await api!.pickFolder('เลือกโฟลเดอร์ตอน เช่น PS035 ไอโฟน18');
    if (d) onOpen(d);
  };
  const room3 = ep?.scripts.filter((s) => s.origin === 'room3').length ?? 0;
  const mine = ep?.scripts.filter((s) => s.origin === 'shortforge').length ?? 0;
  return (
    <>
      <Header
        n={1}
        title="หาไฟล์ตอน"
        sub="เลือกโฟลเดอร์ของตอน โปรแกรมจะหาคลิปไฟนอล บทของตอน และบท Short ที่มีอยู่ให้เอง"
        right={
          <Button variant={ep ? 'secondary' : 'primary'} onClick={pick} disabled={busy}>
            <FolderOpen className="size-4" /> {ep ? 'เปลี่ยนตอน' : 'เลือกโฟลเดอร์ตอน'}
          </Button>
        }
      />
      <JobBar job={job} label="ทำดัชนีคลิปไฟนอล" onCancel={() => api!.cancel('index')} />
      {!ep ? (
        <Panel className="grid place-items-center px-6 py-16 text-center text-sm text-slate-400">
          <FolderOpen className="mb-3 size-8 text-slate-600" />
          ยังไม่ได้เลือกตอน
        </Panel>
      ) : (
        <>
          <Panel className="mb-5">
            <Row ok={!!ep.finalVideo} label="คลิปไฟนอล" value={baseName(ep.finalVideo) || 'ไม่พบ .mp4 ที่รากของโฟลเดอร์ตอน'} />
            <Row
              ok={ep.indexed}
              label="ดัชนีช็อต"
              value={ep.indexed ? `${ep.shotCount} ช็อต · ${sec(ep.durationMs ?? 0)}` : 'ยังไม่ได้ทำ (ทำครั้งเดียว ใช้ได้ทุก Short ของตอนนี้)'}
              action={
                !ep.indexed && ep.finalVideo ? (
                  <Button size="sm" onClick={onIndex} disabled={busy}>
                    ทำดัชนี
                  </Button>
                ) : undefined
              }
            />
            <Row ok={!!ep.long.writer} label="บท Writer" value={baseName(ep.long.writer) || 'ไม่พบ'} />
            <Row ok={!!ep.long.editor} label="บท Editor (Cue sheet)" value={baseName(ep.long.editor) || 'ไม่พบ'} />
            <Row ok={!!ep.long.voiceover} label="บท Voiceover" value={baseName(ep.long.voiceover) || 'ไม่พบ'} />
            <Row ok={!!ep.long.srt} label="ซับคลิปไฟนอล" value={baseName(ep.long.srt) || 'ไม่พบ .srt ใน Long\\'} />
            <Row ok={!!ep.topic} label="การ์ดหัวข้อ" value={ep.topic ?? 'ไม่พบ ## Tags ในไฟล์ Writer (จะใช้ชื่อจาก ปก-การ์ด)'} />
            <Row ok label="บท Short ที่มีแล้ว" value={`ห้องเขียนบท ${room3} เรื่อง · ShortForge ${mine} เรื่อง · เรื่องใหม่เริ่มที่ S${ep.nextS}`} />
          </Panel>
          {ep.missing.length > 0 && (
            <p className="mb-5 text-sm text-red-300">ขาด: {ep.missing.join(' · ')}</p>
          )}
          <p className="mb-5 text-xs text-slate-500">
            ไฟล์ที่โปรแกรมสร้างจะอยู่ใน <span className="font-mono">{ep.out.root}</span> เท่านั้น ไม่แก้ไฟล์ของห้องอื่น
          </p>
          <div className="flex justify-end">
            <Button variant="primary" onClick={onNext} disabled={!ep.finalVideo}>
              ต่อไป: แต่งบท
            </Button>
          </div>
        </>
      )}
    </>
  );
}

// ---------------- 2 แต่งบท ----------------

type Guard = <T>(fn: () => Promise<T>) => Promise<T | undefined>;

function StepWrite({ ep, job, busy, guard, onEpisode, onWritten }: { ep: EpisodeView; job: JobState; busy: boolean; guard: Guard; onEpisode: (e: EpisodeView) => void; onWritten: (names: string[]) => void }) {
  const [count, setCount] = useState('');
  const [types, setTypes] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [result, setResult] = useState<{ written: string[]; notes: string; usage: { input: number; output: number; cacheRead: number } } | null>(null);
  const mine = ep.scripts.filter((s) => s.origin === 'shortforge');

  const run = async () => {
    setResult(null);
    const r = await guard(() => api!.writeShorts(ep.dir, { count: Number(count) || undefined, types: types.length ? types : undefined, note: note.trim() || undefined }));
    if (r) {
      setResult(r);
      onEpisode(r.episode);
    }
  };

  return (
    <>
      <Header n={2} title="แต่งบท Short ด้วย AI" sub={`AI อ่านบท Writer · Editor · Voiceover ของ ${ep.code} แล้วแต่งตามกฎห้องเขียนบท (HCBR) เป็นบล็อกส่งต่อ ไฟล์ละหนึ่งเรื่อง`} />
      <JobBar job={job} label="แต่งบท" onCancel={() => api!.cancel('writer')} />
      <Panel className="mb-5 p-5">
        <div className="grid gap-5 sm:grid-cols-[160px_1fr]">
          <div>
            <SectionLabel>จำนวนเรื่อง</SectionLabel>
            <input
              value={count}
              onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))}
              placeholder="มากที่สุด"
              className="h-10 w-full rounded-lg border border-white/10 bg-ink-900 px-3 text-sm text-white placeholder:text-slate-500"
            />
          </div>
          <div>
            <SectionLabel hint="ไม่เลือก = ตามกฎห้องเขียนบท">ประเภท</SectionLabel>
            <div className="flex flex-wrap gap-2">
              {TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypes((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]))}
                  className={cx('h-10 rounded-lg border px-4 text-sm', types.includes(t) ? 'border-brand bg-brand/15 text-brand' : 'border-white/10 bg-ink-900 text-slate-300')}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-5">
          <SectionLabel>คำสั่งเพิ่มเติม (ไม่บังคับ)</SectionLabel>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="เช่น เน้นเรื่องราคาในไทย หรือ อย่าใช้ฉากรีวิวกล้อง"
            className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-white placeholder:text-slate-500"
          />
        </div>
        <div className="mt-5 flex items-center justify-between gap-4">
          <p className="text-xs text-slate-500">ใช้ Claude API key ของคุณ คิดค่าใช้จ่ายกับบัญชี Anthropic ของคุณโดยตรง แต่งหนึ่งชุดใช้เวลาราว 3–10 นาที</p>
          <Button variant="primary" onClick={run} disabled={busy}>
            <Sparkles className="size-4" /> แต่งบทด้วย AI
          </Button>
        </div>
      </Panel>

      {result && (
        <Panel className="mb-5 p-5">
          <div className="text-sm font-semibold text-emerald-300">แต่งได้ {result.written.length} เรื่อง บันทึกใน ShortForge\script\ แล้ว</div>
          <div className="mt-1 text-xs text-slate-500">
            โทเคน: อ่าน {result.usage.input.toLocaleString()} (จากแคช {result.usage.cacheRead.toLocaleString()}) · เขียน {result.usage.output.toLocaleString()}
          </div>
          {result.notes && <p className="mt-3 whitespace-pre-wrap text-sm text-slate-300">{result.notes}</p>}
          <div className="mt-4 flex justify-end">
            <Button variant="primary" onClick={() => onWritten(result.written)}>
              ต่อไป: เลือกเรื่อง
            </Button>
          </div>
        </Panel>
      )}

      <SectionLabel hint={`${mine.length} เรื่อง`}>บทที่ ShortForge แต่งแล้วในตอนนี้</SectionLabel>
      <Panel>
        {mine.length === 0 ? (
          <div className="px-4 py-6 text-center text-sm text-slate-500">ยังไม่มี</div>
        ) : (
          mine.map((s) => (
            <div key={s.name} className="flex items-center gap-3 border-b border-white/6 px-4 py-2.5 text-[13px] last:border-0">
              <span className="w-24 shrink-0 font-semibold text-slate-100">{s.id}</span>
              <Badge>{s.type}</Badge>
              <span className="min-w-0 flex-1 truncate text-slate-300">{s.handoff.voice[0]}</span>
              <Button size="sm" variant="ghost" onClick={() => api!.openPath(s.file)}>
                <FileText className="size-4" />
              </Button>
            </div>
          ))
        )}
      </Panel>
    </>
  );
}

// ---------------- 3 เลือกเรื่อง ----------------

function StepSelect({ ep, selected, onSelected, onNext }: { ep: EpisodeView; selected: string[]; onSelected: (n: string[]) => void; onNext: () => void }) {
  const [origin, setOrigin] = useState<'all' | 'shortforge' | 'room3'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const list = ep.scripts.filter((s) => origin === 'all' || s.origin === origin);
  const toggle = (n: string) => onSelected(selected.includes(n) ? selected.filter((x) => x !== n) : [...selected, n]);

  return (
    <>
      <Header
        n={3}
        title="เลือกเรื่อง"
        sub="ติ๊กเรื่องที่จะทำต่อ ขั้นถัดไปจะเจนเสียงและตัดต่อเฉพาะเรื่องที่เลือก"
        right={
          <div className="flex gap-1 rounded-lg border border-white/10 bg-ink-900 p-1">
            {(
              [
                ['all', 'ทั้งหมด'],
                ['shortforge', 'ShortForge แต่ง'],
                ['room3', 'ห้องเขียนบท'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setOrigin(k)} className={cx('rounded-md px-3 py-1 text-xs', origin === k ? 'bg-white/10 text-white' : 'text-slate-400')}>
                {l}
              </button>
            ))}
          </div>
        }
      />
      <Panel className="mb-5">
        {list.length === 0 && <div className="px-4 py-8 text-center text-sm text-slate-500">ยังไม่มีบท Short ในตอนนี้ กลับไปขั้นที่ 2 เพื่อแต่งบท</div>}
        {list.map((s) => (
          <ScriptRow key={s.name} s={s} checked={selected.includes(s.name)} onToggle={() => toggle(s.name)} open={open === s.name} onOpen={() => setOpen(open === s.name ? null : s.name)} />
        ))}
      </Panel>
      <div className="flex items-center justify-between">
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => onSelected(list.map((s) => s.name))}>
            เลือกทั้งหมด
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onSelected([])}>
            ล้าง
          </Button>
        </div>
        <Button variant="primary" onClick={onNext} disabled={selected.length === 0}>
          ต่อไป: เจนเสียง ({selected.length} เรื่อง)
        </Button>
      </div>
    </>
  );
}

function ScriptRow({ s, checked, onToggle, open, onOpen }: { s: ShortScript; checked: boolean; onToggle: () => void; open: boolean; onOpen: () => void }) {
  const h = s.handoff;
  return (
    <div className="border-b border-white/6 last:border-0">
      <div className="flex items-center gap-3 px-4 py-3">
        <input type="checkbox" checked={checked} onChange={onToggle} className="size-4 accent-[#ffd400]" aria-label={`เลือก ${s.id}`} />
        <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="w-24 shrink-0 text-[13px] font-semibold text-slate-100">{s.id}</span>
          <Badge tone={s.origin === 'shortforge' ? 'brand' : 'neutral'}>{s.type}</Badge>
          <span className="min-w-0 flex-1 truncate text-[13px] text-slate-300">{h.voice[0]}</span>
          <span className="w-20 shrink-0 text-right text-xs text-slate-500">{s.voiceChars} ตัวอักษร</span>
          <span className="w-16 shrink-0 text-right">{s.voice ? <Badge tone="green">มีเสียง</Badge> : <Badge>ไม่มีเสียง</Badge>}</span>
          <span className="w-16 shrink-0 text-right">{s.video ? <Badge tone="blue">ตัดแล้ว</Badge> : null}</span>
        </button>
      </div>
      {open && (
        <div className="grid gap-4 border-t border-white/6 bg-ink-900/60 px-12 py-4 text-[13px] md:grid-cols-2">
          <div>
            <SectionLabel>บทพากย์</SectionLabel>
            {h.voice.map((p, i) => (
              <p key={i} className="mb-2 text-slate-200">
                <span className="mr-2 text-xs text-slate-500">{i + 1}</span>
                {p}
              </p>
            ))}
          </div>
          <div>
            <SectionLabel>ภาพ</SectionLabel>
            {h.visuals.map((v) => (
              <p key={v.paragraph} className="mb-2 text-slate-400">
                <span className="mr-2 text-xs text-slate-500">{v.paragraph}</span>
                {v.note} {v.label && <Badge className="ml-1">{v.label}</Badge>}
              </p>
            ))}
            {h.onScreenText && <p className="mt-3 text-slate-400">คำบนจอ: {h.onScreenText}</p>}
            {h.closingQuestion && <p className="text-slate-400">คำถามปิด: {h.closingQuestion}</p>}
            {h.warnings.length > 0 && <p className="mt-2 text-red-300">{h.warnings.join(' · ')}</p>}
            <Button size="sm" variant="ghost" className="mt-2" onClick={() => api!.openPath(s.file)}>
              <FileText className="size-4" /> เปิดไฟล์บท
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- 4 เจนเสียง ----------------

function StepVoice({ ep, cfg, selected, job, busy, guard, onEpisode, reloadCfg, onNext }: { ep: EpisodeView; cfg: SettingsView; selected: string[]; job: JobState; busy: boolean; guard: Guard; onEpisode: (e: EpisodeView) => void; reloadCfg: () => Promise<void>; onNext: () => void }) {
  const tts = cfg.settings.tts;
  const [voices, setVoices] = useState<TtsVoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [redo, setRedo] = useState(false);
  const chosen = ep.scripts.filter((s) => selected.includes(s.name));
  const todo = chosen.filter((s) => redo || !s.voice);
  const hasKey = tts.provider === 'google' ? cfg.keys.google : cfg.keys.elevenlabs;
  const voiceId = tts.provider === 'google' ? tts.googleVoice : tts.elevenVoice;

  const loadVoices = useCallback(async () => {
    if (!hasKey) return setVoices([]);
    setLoading(true);
    const v = await guard(() => api!.listVoices(tts.provider));
    setVoices(v ?? []);
    setLoading(false);
  }, [guard, hasKey, tts.provider]);

  useEffect(() => {
    void loadVoices();
  }, [loadVoices]);

  const patch = async (p: Partial<SettingsView['settings']['tts']>) => {
    await api!.setSettings({ tts: { ...tts, ...p } });
    await reloadCfg();
  };

  const run = async () => {
    const r = await guard(() => api!.generateVoices(ep.dir, todo.map((s) => s.name)));
    if (r) onEpisode(r.episode);
  };

  return (
    <>
      <Header n={4} title="เจนเสียงพากย์" sub="เจนเสียงจาก [บทพากย์] ทีละย่อหน้า เว้นช่วงหายใจระหว่างย่อหน้า ซับและภาพจะลงจังหวะตามนี้" />
      <JobBar job={job} label="เจนเสียง" onCancel={() => api!.cancel('tts')} />
      <Panel className="mb-5 p-5">
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <SectionLabel>ผู้ให้บริการเสียง</SectionLabel>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['google', 'Google Cloud TTS', 'แบบพื้นฐาน · ราคาถูก'],
                  ['elevenlabs', 'ElevenLabs', 'แบบโปร · เสียงเป็นธรรมชาติ'],
                ] as const
              ).map(([k, l, d]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => patch({ provider: k })}
                  className={cx('rounded-lg border px-3 py-2 text-left', tts.provider === k ? 'border-brand bg-brand/10' : 'border-white/10 bg-ink-900')}
                >
                  <div className={cx('text-sm font-semibold', tts.provider === k ? 'text-brand' : 'text-slate-100')}>{l}</div>
                  <div className="text-xs text-slate-500">{d}</div>
                </button>
              ))}
            </div>
          </div>
          <div>
            <SectionLabel hint={loading ? 'กำลังโหลด…' : `${voices.length} เสียง`}>เสียงพากย์</SectionLabel>
            {!hasKey ? (
              <p className="text-sm text-red-300">ยังไม่ได้ใส่ API key ของ {tts.provider === 'google' ? 'Google Cloud' : 'ElevenLabs'} ในหน้าตั้งค่า</p>
            ) : (
              <select
                value={voiceId}
                onChange={(e) => patch(tts.provider === 'google' ? { googleVoice: e.target.value } : { elevenVoice: e.target.value })}
                className="h-10 w-full rounded-lg border border-white/10 bg-ink-900 px-3 text-sm text-white"
              >
                <option value="">— เลือกเสียง —</option>
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                    {v.detail ? ` · ${v.detail}` : ''}
                  </option>
                ))}
              </select>
            )}
            {tts.provider === 'google' ? (
              <label className="mt-3 flex items-center gap-3 text-xs text-slate-400">
                ความเร็ว
                <input type="range" min={0.8} max={1.3} step={0.05} value={tts.googleRate} onChange={(e) => patch({ googleRate: Number(e.target.value) })} className="flex-1 accent-[#ffd400]" />
                <span className="w-10 text-right text-slate-200">{tts.googleRate.toFixed(2)}×</span>
              </label>
            ) : (
              <label className="mt-3 flex items-center gap-3 text-xs text-slate-400">
                โมเดล
                <select value={tts.elevenModel} onChange={(e) => patch({ elevenModel: e.target.value })} className="h-8 flex-1 rounded-md border border-white/10 bg-ink-900 px-2 text-xs text-white">
                  <option value="eleven_v3">eleven_v3 (รองรับภาษาไทย)</option>
                  <option value="eleven_multilingual_v2">eleven_multilingual_v2</option>
                  <option value="eleven_flash_v2_5">eleven_flash_v2_5 (เร็ว ถูก)</option>
                </select>
              </label>
            )}
          </div>
        </div>
      </Panel>

      <Panel className="mb-5">
        {chosen.length === 0 && <div className="px-4 py-8 text-center text-sm text-slate-500">ยังไม่ได้เลือกเรื่องในขั้นที่ 3</div>}
        {chosen.map((s) => (
          <div key={s.name} className="flex items-center gap-3 border-b border-white/6 px-4 py-2.5 text-[13px] last:border-0">
            <span className="w-24 shrink-0 font-semibold text-slate-100">{s.id}</span>
            <Badge>{s.type}</Badge>
            <span className="w-20 shrink-0 text-xs text-slate-500">{s.voiceChars} ตัวอักษร</span>
            {job.state === 'running' && job.item === s.name && <Loader2 className="size-4 animate-spin text-brand" />}
            <div className="min-w-0 flex-1">{s.voice ? <audio controls preload="none" src={fileUrl(s.voice)} className="h-8 w-full" /> : <span className="text-xs text-slate-500">ยังไม่มีเสียง</span>}</div>
          </div>
        ))}
      </Panel>

      <div className="flex items-center justify-between gap-4">
        <label className="flex items-center gap-2 text-sm text-slate-400">
          <input type="checkbox" checked={redo} onChange={(e) => setRedo(e.target.checked)} className="size-4 accent-[#ffd400]" />
          เจนใหม่ทับเรื่องที่มีเสียงแล้ว
        </label>
        <div className="flex gap-2">
          <Button variant="primary" onClick={run} disabled={busy || todo.length === 0 || !hasKey || !voiceId}>
            <AudioLines className="size-4" /> เจนเสียง {todo.length} เรื่อง
          </Button>
          <Button onClick={onNext} disabled={chosen.length === 0}>
            ต่อไป: ตัดต่อ
          </Button>
        </div>
      </div>
    </>
  );
}

// ---------------- 5 ตัดต่อ ----------------

function StepRender({ ep, selected, job, busy, guard, onEpisode, renders, onRenders }: { ep: EpisodeView; selected: string[]; job: JobState; busy: boolean; guard: Guard; onEpisode: (e: EpisodeView) => void; renders: RenderResult['results']; onRenders: (r: RenderResult['results']) => void }) {
  const chosen = ep.scripts.filter((s) => selected.includes(s.name));
  const ready = chosen.filter((s) => s.voice);
  const byName = useMemo(() => new Map(renders.map((r) => [r.name, r])), [renders]);

  const run = async () => {
    const r = await guard(() => api!.renderShorts(ep.dir, ready.map((s) => s.name)));
    if (r) {
      onRenders(r.results);
      onEpisode(r.episode);
    }
  };

  return (
    <>
      <Header
        n={5}
        title="ตัดต่อ"
        sub="ตัดภาพจากคลิปไฟนอลตาม [ภาพ] ในบท ใส่ซับคาราโอเกะ การ์ด และโลโก้ ตามสเปก Plainsight V.3.3"
        right={
          <Button onClick={() => api!.openPath(ep.out.video)}>
            <FolderOpen className="size-4" /> เปิดโฟลเดอร์คลิป
          </Button>
        }
      />
      <JobBar job={job} label={`ตัดต่อ${job.item ? ` ${job.item}` : ''}`} onCancel={() => api!.cancel('render')} />
      {chosen.length > ready.length && <p className="mb-4 text-sm text-slate-400">{chosen.length - ready.length} เรื่องยังไม่มีเสียง จะข้ามไปก่อน</p>}
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {chosen.map((s) => {
          const r = byName.get(s.name);
          return (
            <Panel key={s.name} className="overflow-hidden">
              <div className="aspect-[9/16] bg-black">
                {s.video ? <video controls preload="metadata" src={`${fileUrl(s.video)}?v=${r?.elapsedMs ?? 0}`} className="size-full" /> : <div className="grid size-full place-items-center text-xs text-slate-600">{s.voice ? 'ยังไม่ได้ตัด' : 'ยังไม่มีเสียง'}</div>}
              </div>
              <div className="px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-semibold text-slate-100">{s.id}</span>
                  <Badge>{s.type}</Badge>
                  {r && <span className="ml-auto text-xs text-slate-500">{sec(r.durationMs)}</span>}
                </div>
                {r?.warnings.map((w) => (
                  <p key={w} className="mt-1 text-xs text-amber-300">
                    {w}
                  </p>
                ))}
                {s.video && (
                  <Button size="sm" variant="ghost" className="mt-1 -ml-2" onClick={() => api!.showInFolder(s.video!)}>
                    แสดงในโฟลเดอร์
                  </Button>
                )}
              </div>
            </Panel>
          );
        })}
      </div>
      <div className="flex justify-end">
        <Button variant="primary" onClick={run} disabled={busy || ready.length === 0}>
          <Clapperboard className="size-4" /> ตัดต่อ {ready.length} เรื่อง
        </Button>
      </div>
    </>
  );
}

// ---------------- ตั้งค่า ----------------

function SettingsModal({ cfg, onClose, reload, guard }: { cfg: SettingsView; onClose: () => void; reload: () => Promise<void>; guard: Guard }) {
  const s = cfg.settings;
  const set = async (p: Partial<typeof s>) => {
    await guard(() => api!.setSettings(p));
    await reload();
  };
  const pickFile = async (key: 'logo' | 'background' | 'specFile' | 'ffmpeg', title: string, ext: string[]) => {
    const f = await api!.pickFile(title, ext);
    if (f) await set({ [key]: f });
  };
  const pickAssets = async () => {
    const d = await api!.pickFolder('เลือกโฟลเดอร์ชุดกราฟิก (ฟอนต์ ภาพพื้นหลัง โลโก้ ไฟล์กฎ)');
    if (d) await set({ assetsDir: d });
  };

  return (
    <Modal title="ตั้งค่า" onClose={onClose} wide>
      <div className="space-y-6">
        <section>
          <SectionLabel hint={cfg.encryption ? 'เข้ารหัสเก็บในเครื่องนี้ ไม่แสดงกลับ' : 'เครื่องนี้เข้ารหัสไม่ได้'}>API key</SectionLabel>
          <KeyRow name="claude" label="Claude (แต่งบท)" set={cfg.keys.claude} hint={`โมเดล ${cfg.writerModel} · สร้าง key ที่ platform.claude.com`} reload={reload} guard={guard} />
          <KeyRow name="google" label="Google Cloud (เสียงพื้นฐาน)" set={cfg.keys.google} hint="เปิด Cloud Text-to-Speech API ในโปรเจกต์ก่อน" reload={reload} guard={guard} />
          <KeyRow name="elevenlabs" label="ElevenLabs (เสียงโปร)" set={cfg.keys.elevenlabs} hint="ไม่บังคับ" reload={reload} guard={guard} />
        </section>
        <section>
          <SectionLabel>ชุดกราฟิกและกฎ</SectionLabel>
          <Panel>
            <Row ok={!!s.assetsDir} label="โฟลเดอร์ชุดกราฟิก" value={s.assetsDir || 'ยังไม่ได้เลือก (ฟอนต์ Sarabun, _bg.jpg, PS-Logo-Short.png, ไฟล์กฎ)'} action={<Button size="sm" onClick={pickAssets}>เลือก</Button>} />
            <Row ok={!!cfg.resolved.background} label="ภาพพื้นหลัง" value={baseName(cfg.resolved.background) || 'ไม่พบ'} action={<Button size="sm" onClick={() => pickFile('background', 'ภาพพื้นหลัง 1080×1920', ['jpg', 'jpeg', 'png'])}>เลือก</Button>} />
            <Row ok={!!cfg.resolved.logo} label="โลโก้ (PNG)" value={baseName(cfg.resolved.logo) || 'ไม่ใส่โลโก้'} action={<Button size="sm" onClick={() => pickFile('logo', 'โลโก้ PNG โปร่งใส', ['png'])}>เลือก</Button>} />
            <Row ok={!!cfg.resolved.spec} label="กฎห้องเขียนบท" value={baseName(cfg.resolved.spec) || 'ไม่พบ (Script Writer HCBR .txt)'} action={<Button size="sm" onClick={() => pickFile('specFile', 'ไฟล์กฎห้องเขียนบท', ['txt', 'md'])}>เลือก</Button>} />
          </Panel>
        </section>
        <section>
          <SectionLabel>FFmpeg</SectionLabel>
          <Panel>
            <Row ok={cfg.ffmpegOk} label="สถานะ" value={cfg.ffmpegOk ? `พร้อมใช้ (${s.ffmpeg || 'จาก PATH'})` : 'ไม่พบ ffmpeg (ติดตั้ง FFmpeg หรือเลือก ffmpeg.exe)'} action={<Button size="sm" onClick={() => pickFile('ffmpeg', 'ffmpeg.exe', ['exe'])}>เลือก</Button>} />
          </Panel>
        </section>
      </div>
    </Modal>
  );
}

function KeyRow({ name, label, set, hint, reload, guard }: { name: 'claude' | 'google' | 'elevenlabs'; label: string; set: boolean; hint: string; reload: () => Promise<void>; guard: Guard }) {
  const [value, setValue] = useState('');
  const save = async (v: string) => {
    await guard(() => api!.setSecret(name, v));
    setValue('');
    await reload();
  };
  return (
    <div className="mb-2 flex items-center gap-3">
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
      <Button size="sm" variant="primary" disabled={!value.trim()} onClick={() => save(value)}>
        บันทึก
      </Button>
      {set && (
        <Button size="sm" variant="ghost" onClick={() => save('')}>
          ลบ
        </Button>
      )}
      {set ? <Badge tone="green">ตั้งแล้ว</Badge> : <Badge>ยังไม่ตั้ง</Badge>}
    </div>
  );
}
