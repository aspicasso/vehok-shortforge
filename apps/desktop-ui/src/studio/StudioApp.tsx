/**
 * ShortForge Desktop: 5 ขั้นตอนจริงบนไฟล์ในเครื่อง
 * 1 หาไฟล์ตอน → 2 หาเรื่อง (ย่อ ไม่หักเครดิต) → 3 เลือกเรื่องแล้วแต่งเต็ม (หักเครดิต) → 4 เจนเสียง → 5 ตัดต่อ
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AudioLines, CircleAlert, Clapperboard, Coins, FileText, FolderOpen, ListChecks, Loader2, Lock, PenLine, Play, Plus, Search, Settings2, Sparkles, Trash2, X } from 'lucide-react';
import { Badge, Button, Panel, SectionLabel, Toggle } from '../components/ui';
import { cx } from '../lib/format';
import { baseName, errText, fileUrl, type EpisodeView, type JobEvent, type RenderResult, type SettingsView, type ShortScript, type ShowOptions, type TtsProvider, type TtsVoice, type WriteResult } from './api';
import { api, Header, IDLE, INPUT, JobBar, ProTag, Row, sec, type Guard, type JobState } from './parts';
import { SettingsModal } from './Settings';

type Step = 1 | 2 | 3 | 4 | 5;
const STEPS: { n: Step; title: string; icon: typeof FolderOpen }[] = [
  { n: 1, title: 'หาไฟล์ตอน', icon: FolderOpen },
  { n: 2, title: 'หาเรื่อง', icon: Search },
  { n: 3, title: 'เลือกเรื่อง · แต่งบท', icon: ListChecks },
  { n: 4, title: 'เจนเสียง', icon: AudioLines },
  { n: 5, title: 'ตัดต่อ', icon: Clapperboard },
];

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
        if (e.state === 'running') Object.assign(next, { detail: undefined, pct: undefined, message: undefined, item: undefined });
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
    return <div className="grid h-full place-items-center p-10 text-center text-slate-300">หน้านี้ต้องเปิดในโปรแกรม ShortForge Desktop (ไม่ใช่เบราว์เซอร์)</div>;
  }

  const busy = Object.values(jobs).some((j) => j.state === 'running');
  const missing = cfg ? [!cfg.ffmpegOk && 'FFmpeg', !cfg.keys.claude && 'Claude API key', !cfg.keys.google && !cfg.keys.elevenlabs && 'API key เสียงพากย์', !cfg.resolved.background && 'ภาพพื้นหลังของช่อง'].filter(Boolean) : [];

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
            return (
              <button
                key={s.n}
                type="button"
                disabled={s.n > 1 && !ep}
                onClick={() => setStep(s.n)}
                className={cx('flex items-center gap-3 rounded-lg px-3 py-2 text-left text-[13px] transition-colors disabled:opacity-35', step === s.n ? 'bg-brand/12 text-brand' : 'text-slate-300 hover:bg-white/5')}
              >
                <span className={cx('grid size-6 place-items-center rounded-md text-[11px] font-bold', step === s.n ? 'bg-brand text-black' : 'bg-white/8')}>{s.n}</span>
                <Icon className="size-4 opacity-70" />
                {s.title}
              </button>
            );
          })}
        </nav>
        <div className="mt-auto space-y-2 p-3">
          {cfg && (
            <button type="button" onClick={() => setShowSettings(true)} className="w-full rounded-lg border border-white/8 bg-ink-850 px-3 py-2 text-left hover:bg-ink-800">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span className="truncate">{cfg.channel.name}</span>
                <Badge tone={cfg.plan.id === 'pro' ? 'brand' : 'neutral'}>{cfg.plan.name}</Badge>
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-[13px] font-semibold text-slate-100">
                <Coins className="size-4 text-brand" /> {cfg.credits.remaining} / {cfg.credits.total} เครดิต
              </div>
            </button>
          )}
          <Button className="w-full" onClick={() => setShowSettings(true)}>
            <Settings2 className="size-4" /> ตั้งค่า
            {missing.length > 0 && <span className="size-2 rounded-full bg-red-400" />}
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
          {missing.length > 0 && step === 1 && (
            <div className="mb-5 flex items-center gap-3 rounded-lg border border-brand/30 bg-brand/8 px-4 py-3 text-sm text-slate-200">
              <Settings2 className="size-4 text-brand" />
              <div className="flex-1">ยังตั้งค่าไม่ครบ: {missing.join(' · ')}</div>
              <Button size="sm" variant="primary" onClick={() => setShowSettings(true)}>
                เปิดหน้าตั้งค่า
              </Button>
            </div>
          )}

          {step === 1 && <StepEpisode ep={ep} job={jobs.index ?? IDLE} busy={busy} guard={guard} onOpen={openEpisode} onEpisode={setEp} onNext={() => setStep(2)} />}
          {step === 2 && ep && cfg && <StepIdeas ep={ep} cfg={cfg} job={jobs.ideas ?? IDLE} busy={busy} guard={guard} reloadCfg={reloadCfg} onEpisode={setEp} onDone={() => setStep(3)} onSettings={() => setShowSettings(true)} />}
          {step === 3 && ep && cfg && <StepSelect ep={ep} cfg={cfg} job={jobs.writer ?? IDLE} busy={busy} guard={guard} reloadCfg={reloadCfg} onEpisode={setEp} selected={selected} onSelected={setSelected} onBack={() => setStep(2)} onNext={() => setStep(4)} />}
          {step === 4 && ep && cfg && <StepVoice ep={ep} cfg={cfg} selected={selected} job={jobs.tts ?? IDLE} busy={busy} guard={guard} onEpisode={setEp} reloadCfg={reloadCfg} onNext={() => setStep(5)} />}
          {step === 5 && ep && cfg && <StepRender ep={ep} cfg={cfg} selected={selected} job={jobs.render ?? IDLE} busy={busy} guard={guard} onEpisode={setEp} reloadCfg={reloadCfg} renders={renders} onRenders={setRenders} />}
        </div>
      </main>

      {showSettings && cfg && <SettingsModal cfg={cfg} episodeDir={ep?.dir} onClose={() => setShowSettings(false)} reload={reloadCfg} guard={guard} />}
    </div>
  );
}

// ---------------- 1 หาไฟล์ตอน ----------------

function StepEpisode({ ep, job, busy, guard, onOpen, onEpisode, onNext }: { ep: EpisodeView | null; job: JobState; busy: boolean; guard: Guard; onOpen: (d: string) => void; onEpisode: (e: EpisodeView) => void; onNext: () => void }) {
  const pick = async () => {
    const d = await api!.pickFolder('เลือกโฟลเดอร์ของตอน');
    if (d) onOpen(d);
  };
  const names = (files: string[], max = 3) => files.slice(0, max).map(baseName).join(' · ') + (files.length > max ? ` · อีก ${files.length - max} ไฟล์` : '');
  const texts = ep?.sources.texts.map((t) => t.file) ?? [];
  const usable = !!ep && texts.length + ep.sources.subs.length > 0;
  return (
    <>
      <Header
        n={1}
        title="หาไฟล์ตอน"
        sub="เลือกโฟลเดอร์ของตอน โปรแกรมจะสแกนหาวิดีโอ ไฟล์ข้อความ และซับให้เอง"
        right={
          <Button variant={ep ? 'secondary' : 'primary'} onClick={pick} disabled={busy}>
            <FolderOpen className="size-4" /> {ep ? 'เปลี่ยนตอน' : 'เลือกโฟลเดอร์ตอน'}
          </Button>
        }
      />
      <JobBar job={job} label="ทำดัชนีวิดีโอ" onCancel={() => api!.cancel('index')} />
      {!ep ? (
        <Panel className="grid place-items-center px-6 py-16 text-center text-sm text-slate-400">
          <FolderOpen className="mb-3 size-8 text-slate-600" />
          ยังไม่ได้เลือกตอน
          <p className="mt-2 max-w-md text-xs text-slate-500">ในโฟลเดอร์ควรมีวิดีโอของตอน (.mp4) และไฟล์ข้อความอย่างน้อยหนึ่งไฟล์ จะเป็น transcript, voiceover, editor หรือ writer ก็ได้ (.txt .md .srt)</p>
        </Panel>
      ) : (
        <>
          <Panel className="mb-3">
            <Row ok={!!ep.finalVideo} label={`วิดีโอ · ${ep.sources.videos.length} ไฟล์`} value={ep.finalVideo ? `ใช้ ${baseName(ep.finalVideo)}${ep.sources.videos.length > 1 ? ' (ไฟล์ใหญ่สุด)' : ''}` : 'ไม่พบ .mp4'} />
            <Row ok={texts.length > 0} label={`ข้อความ · ${texts.length} ไฟล์`} value={texts.length ? names(texts) : 'ไม่พบ .txt หรือ .md'} />
            <Row ok={ep.sources.subs.length > 0} label={`ซับ · ${ep.sources.subs.length} ไฟล์`} value={ep.sources.subs.length ? names(ep.sources.subs) : 'ไม่มี .srt (ไม่บังคับ มีแล้วเวลาภาพแม่นขึ้น)'} />
            <Row
              ok={ep.indexed}
              label="ดัชนีช็อต"
              value={ep.indexed ? `${ep.shotCount} ช็อต · ${sec(ep.durationMs ?? 0)}` : 'ยังไม่ได้ทำ (ทำครั้งเดียวต่อวิดีโอ)'}
              action={
                !ep.indexed && ep.finalVideo ? (
                  <Button size="sm" onClick={() => guard(async () => onEpisode(await api!.indexEpisode(ep.dir)))} disabled={busy}>
                    ทำดัชนี
                  </Button>
                ) : undefined
              }
            />
            <Row ok label="บท Short ที่มีแล้ว" value={`${ep.scripts.length} เรื่อง · เรื่องใหม่เริ่มที่ S${ep.nextS}`} />
          </Panel>
          <p className="mb-5 text-xs text-slate-500">
            ใช้ไฟล์ข้อความทุกไฟล์ที่เจอเป็นข้อมูลแต่งบท ไม่ต้องตั้งชื่อตามแบบ · ไฟล์ที่โปรแกรมสร้างอยู่ใน <span className="font-mono">{ep.out.root}</span> เท่านั้น
          </p>
          {ep.missing.length > 0 && <p className="mb-5 text-sm text-red-300">ขาด: {ep.missing.join(' · ')}</p>}
          <div className="flex justify-end">
            <Button variant="primary" onClick={onNext} disabled={!ep.finalVideo || !usable}>
              ต่อไป: หาเรื่อง
            </Button>
          </div>
        </>
      )}
    </>
  );
}

// ---------------- 2 หาเรื่อง ----------------

function StepIdeas({ ep, cfg, job, busy, guard, reloadCfg, onEpisode, onDone, onSettings }: { ep: EpisodeView; cfg: SettingsView; job: JobState; busy: boolean; guard: Guard; reloadCfg: () => Promise<void>; onEpisode: (e: EpisodeView) => void; onDone: () => void; onSettings: () => void }) {
  const [count, setCount] = useState('');
  const [types, setTypes] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const s = cfg.settings;
  const full = s.channels.length >= cfg.plan.channels;

  const run = async () => {
    const r = await guard(() => api!.findIdeas(ep.dir, { count: Number(count) || undefined, types: types.length ? types : undefined, note: note.trim() || undefined }));
    if (r) {
      onEpisode(r.episode);
      onDone();
    }
  };
  const switchChannel = async (id: string) => {
    await guard(() => api!.setSettings({ activeChannel: id }));
    await reloadCfg();
  };

  return (
    <>
      <Header n={2} title="หาเรื่อง" sub="AI อ่านข้อมูลของตอนแล้วเสนอหัวเรื่องกับเรื่องย่อสั้นๆ ยังไม่แต่งบทเต็ม จึงไม่หักเครดิต" />
      <JobBar job={job} label="หาเรื่อง" onCancel={() => api!.cancel('ideas')} />
      <Panel className="mb-5 p-5">
        <SectionLabel hint={`แพ็กเกจ ${cfg.plan.name} มีได้ ${cfg.plan.channels} ช่อง`}>ช่อง</SectionLabel>
        <div className="mb-5 flex flex-wrap gap-2">
          {s.channels.map((c) => (
            <button key={c.id} type="button" onClick={() => switchChannel(c.id)} className={cx('h-10 rounded-lg border px-4 text-sm', c.id === s.activeChannel ? 'border-brand bg-brand/15 text-brand' : 'border-white/10 bg-ink-900 text-slate-300')}>
              {c.name}
            </button>
          ))}
          <button type="button" onClick={onSettings} className="flex h-10 items-center gap-2 rounded-lg border border-dashed border-white/15 px-4 text-sm text-slate-400 hover:text-white" title={full ? `เพิ่มช่องละ ${cfg.extraChannelThb} บาทต่อเดือน` : 'เพิ่มช่องในหน้าตั้งค่า'}>
            {full ? <Lock className="size-3.5" /> : <Plus className="size-4" />} เพิ่มช่อง{full && ` · +${cfg.extraChannelThb} บาท/เดือน`}
          </button>
        </div>

        <div className="grid gap-5 sm:grid-cols-[160px_1fr]">
          <div>
            <SectionLabel>จำนวนเรื่อง</SectionLabel>
            <input value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="ระบบเลือกให้" className={INPUT} />
          </div>
          <div>
            <SectionLabel hint="ไม่เลือก = ทุกประเภทที่ใช้ได้">ประเภท (สูตรแต่งของช่อง)</SectionLabel>
            <div className="flex flex-wrap gap-2">
              {cfg.formulas.map((f) => (
                <button
                  key={f.name}
                  type="button"
                  disabled={f.locked}
                  title={f.locked ? `${f.hint} · ใช้ได้ในแพ็กเกจ Pro` : f.hint}
                  onClick={() => setTypes((x) => (x.includes(f.name) ? x.filter((y) => y !== f.name) : [...x, f.name]))}
                  className={cx('flex h-10 items-center gap-2 rounded-lg border px-4 text-sm disabled:cursor-not-allowed', types.includes(f.name) ? 'border-brand bg-brand/15 text-brand' : 'border-white/10 bg-ink-900 text-slate-300', f.locked && 'text-slate-500')}
                >
                  {f.locked && <Lock className="size-3.5" />}
                  {f.name}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-5">
          <SectionLabel hint={cfg.plan.customNote ? 'ไม่บังคับ' : <ProTag />}>คำสั่งเพิ่มเติม</SectionLabel>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} disabled={!cfg.plan.customNote} placeholder={cfg.plan.customNote ? 'เช่น เน้นเรื่องราคาในไทย หรือ อย่าใช้ฉากรีวิวกล้อง' : 'แพ็กเกจ Basic ใช้สูตรมาตรฐานของช่อง'} className={cx(INPUT, 'h-auto py-2')} />
        </div>
        <div className="mt-5 flex items-center justify-between gap-4">
          <p className="text-xs text-slate-500">ใช้เวลาราว 1 นาที · ได้หัวเรื่องกับเรื่องย่อ เลือกแล้วค่อยแต่งเต็มในขั้นถัดไป</p>
          <Button variant="primary" onClick={run} disabled={busy}>
            <Sparkles className="size-4" /> หาเรื่อง
          </Button>
        </div>
      </Panel>
      {ep.ideas.some((i) => !i.script) && (
        <div className="flex justify-end">
          <Button onClick={onDone}>ไปดูเรื่องที่หาไว้แล้ว ({ep.ideas.filter((i) => !i.script).length})</Button>
        </div>
      )}
    </>
  );
}

// ---------------- 3 เลือกเรื่อง · แต่งบทเต็ม ----------------

function StepSelect({ ep, cfg, job, busy, guard, reloadCfg, onEpisode, selected, onSelected, onBack, onNext }: { ep: EpisodeView; cfg: SettingsView; job: JobState; busy: boolean; guard: Guard; reloadCfg: () => Promise<void>; onEpisode: (e: EpisodeView) => void; selected: string[]; onSelected: (n: string[]) => void; onBack: () => void; onNext: () => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [result, setResult] = useState<WriteResult | null>(null);
  const ideas = ep.ideas.filter((i) => !i.script);
  const chosen = ideas.filter((i) => picked.includes(i.id));
  const model = cfg.writerModel;
  const cost = cfg.creditCost[model] * chosen.length;
  const short = cost > cfg.credits.remaining;
  const toggleIdea = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const toggle = (n: string) => onSelected(selected.includes(n) ? selected.filter((x) => x !== n) : [...selected, n]);

  const write = async () => {
    setResult(null);
    const r = await guard(() => api!.writeShorts(ep.dir, chosen.map((i) => i.id)));
    await reloadCfg();
    if (r) {
      setResult(r);
      onEpisode(r.episode);
      setPicked([]);
      onSelected([...new Set([...selected, ...r.written])]);
    } else {
      onEpisode(await api!.scanEpisode(ep.dir));
    }
  };
  const setModel = async (m: typeof model) => {
    await guard(() => api!.setSettings({ writerModel: m }));
    await reloadCfg();
  };
  const drop = async () => {
    const ids = ideas.filter((i) => !picked.includes(i.id)).map((i) => i.id);
    const v = await guard(() => api!.removeIdeas(ep.dir, ids));
    if (v) onEpisode(v);
  };

  return (
    <>
      <Header
        n={3}
        title="เลือกเรื่อง · แต่งบทเต็ม"
        sub="ติ๊กเรื่องที่เอา แล้วกดแต่งบทเต็ม หักเครดิตเฉพาะเรื่องที่แต่งสำเร็จ"
        right={
          <Button onClick={onBack} disabled={busy}>
            <Search className="size-4" /> หาเรื่องเพิ่ม
          </Button>
        }
      />
      <JobBar job={job} label="แต่งบทเต็ม" onCancel={() => api!.cancel('writer')} />

      <SectionLabel hint={`${ideas.length} เรื่อง`}>เรื่องที่ AI เสนอ (ยังไม่แต่ง)</SectionLabel>
      <Panel className="mb-3">
        {ideas.length === 0 && <div className="px-4 py-6 text-center text-sm text-slate-500">ยังไม่มีเรื่องรอแต่ง กด "หาเรื่องเพิ่ม" ด้านบน</div>}
        {ideas.map((i) => (
          <label key={i.id} className="flex cursor-pointer items-start gap-3 border-b border-white/6 px-4 py-3 last:border-0 hover:bg-white/3">
            <input type="checkbox" checked={picked.includes(i.id)} onChange={() => toggleIdea(i.id)} disabled={busy} className="mt-1 size-4 accent-[#ffd400]" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-100">{i.title}</span>
                <Badge>{i.type}</Badge>
                {job.state === 'running' && job.item === i.id && <Loader2 className="size-4 animate-spin text-brand" />}
              </div>
              <p className="mt-0.5 text-[13px] text-slate-400">{i.summary}</p>
            </div>
          </label>
        ))}
      </Panel>
      {ideas.length > 0 && (
        <Panel className="mb-6 flex flex-wrap items-center gap-4 px-4 py-3">
          <div className="flex gap-1 rounded-lg border border-white/10 bg-ink-900 p-1">
            {(Object.keys(cfg.modelLabel) as (typeof model)[]).map((m) => {
              const locked = !cfg.plan.models.includes(m);
              return (
                <button key={m} type="button" disabled={locked || busy} onClick={() => setModel(m)} title={locked ? 'ใช้ได้ในแพ็กเกจ Pro' : undefined} className={cx('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs disabled:cursor-not-allowed', model === m ? 'bg-brand/20 text-brand' : 'text-slate-400', locked && 'text-slate-600')}>
                  {locked && <Lock className="size-3" />}
                  {cfg.modelLabel[m]} · {cfg.creditCost[m]} เครดิต/เรื่อง
                </button>
              );
            })}
          </div>
          <div className={cx('ml-auto text-sm', short ? 'text-red-300' : 'text-slate-300')}>
            {chosen.length} เรื่อง · หัก {cost} เครดิต · เหลือ {cfg.credits.remaining}
          </div>
          <Button size="sm" variant="ghost" onClick={drop} disabled={busy || picked.length === ideas.length} title="ลบเรื่องที่ไม่ได้ติ๊กออกจากรายการ">
            <Trash2 className="size-4" /> ลบที่ไม่เอา
          </Button>
          <Button variant="primary" onClick={write} disabled={busy || chosen.length === 0 || short}>
            <PenLine className="size-4" /> แต่งบทเต็ม {chosen.length || ''} เรื่อง
          </Button>
        </Panel>
      )}

      {result && (
        <Panel className="mb-6 px-4 py-3 text-sm">
          <span className="font-semibold text-emerald-300">แต่งได้ {result.written.length} เรื่อง หัก {result.spent} เครดิต</span>
          {result.failed.map((f) => (
            <p key={f.title} className="mt-1 text-amber-300">
              ไม่ได้แต่ง (ไม่หักเครดิต) · {f.title}: {f.reason}
            </p>
          ))}
        </Panel>
      )}

      <SectionLabel hint={`เลือก ${selected.length} จาก ${ep.scripts.length} เรื่อง`}>บทเต็ม (เลือกเพื่อเจนเสียงและตัดต่อ)</SectionLabel>
      <Panel className="mb-5">
        {ep.scripts.length === 0 && <div className="px-4 py-6 text-center text-sm text-slate-500">ยังไม่มีบทเต็ม</div>}
        {ep.scripts.map((s) => (
          <ScriptRow key={s.name} s={s} checked={selected.includes(s.name)} onToggle={() => toggle(s.name)} open={open === s.name} onOpen={() => setOpen(open === s.name ? null : s.name)} />
        ))}
      </Panel>
      <div className="flex justify-end">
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
          <span className="w-28 shrink-0 truncate text-[13px] font-semibold text-slate-100">{s.id}</span>
          <Badge tone={s.origin === 'shortforge' ? 'brand' : 'neutral'}>{s.type}</Badge>
          <span className="min-w-0 flex-1 truncate text-[13px] text-slate-300">{h.coverTitle ? h.coverTitle.replace(/\*/g, '').replace(/\s*\|\s*/g, ' · ') : h.voice[0]}</span>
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
                {v.note}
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
  const elevenLocked = !cfg.plan.elevenlabs;
  const provider: TtsProvider = tts.provider === 'elevenlabs' && elevenLocked ? 'google' : tts.provider;
  const [voices, setVoices] = useState<TtsVoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [gender, setGender] = useState<'all' | 'male' | 'female'>('all');
  const [manual, setManual] = useState('');
  const [sample, setSample] = useState<{ voice: string; url: string } | null>(null);
  const [sampling, setSampling] = useState(false);
  const [redo, setRedo] = useState(false);
  const chosen = ep.scripts.filter((s) => selected.includes(s.name));
  const todo = chosen.filter((s) => redo || !s.voice);
  const hasKey = provider === 'google' ? cfg.keys.google : cfg.keys.elevenlabs;
  const voiceId = provider === 'google' ? tts.googleVoice : tts.elevenVoice;
  const shown = voices.filter((v) => gender === 'all' || v.gender === gender);

  const loadVoices = useCallback(async () => {
    if (!hasKey) return setVoices([]);
    setLoading(true);
    const v = await guard(() => api!.listVoices(provider));
    setVoices(v ?? []);
    setLoading(false);
  }, [guard, hasKey, provider]);

  useEffect(() => {
    void loadVoices();
  }, [loadVoices]);

  const patch = async (p: Partial<SettingsView['settings']['tts']>) => {
    await api!.setSettings({ tts: p });
    await reloadCfg();
  };
  const setVoice = (id: string) => patch(provider === 'google' ? { googleVoice: id } : { elevenVoice: id });
  const listen = async () => {
    setSampling(true);
    const f = await guard(() => api!.previewVoice(provider, voiceId));
    if (f) setSample({ voice: voiceId, url: fileUrl(f) });
    setSampling(false);
  };
  const run = async () => {
    const r = await guard(() => api!.generateVoices(ep.dir, todo.map((s) => s.name)));
    if (r) onEpisode(r.episode);
  };

  return (
    <>
      <Header n={4} title="เจนเสียงพากย์" sub="เจนเสียงจากบทพากย์ทีละย่อหน้า ใช้ API key เสียงของคุณเอง ค่าเสียงคิดกับบัญชีของคุณโดยตรง" />
      <JobBar job={job} label="เจนเสียง" onCancel={() => api!.cancel('tts')} />
      <Panel className="mb-5 p-5">
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <SectionLabel>ผู้ให้บริการเสียง</SectionLabel>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['google', 'Google Cloud TTS', 'ราคาถูก มีทั้งเสียงชายและหญิง', false],
                  ['elevenlabs', 'ElevenLabs', 'เสียงเป็นธรรมชาติ ใช้ key ของคุณ', elevenLocked],
                ] as const
              ).map(([k, l, d, locked]) => (
                <button key={k} type="button" disabled={locked} onClick={() => patch({ provider: k })} className={cx('rounded-lg border px-3 py-2 text-left disabled:cursor-not-allowed', provider === k ? 'border-brand bg-brand/10' : 'border-white/10 bg-ink-900')}>
                  <div className={cx('flex items-center gap-2 text-sm font-semibold', provider === k ? 'text-brand' : locked ? 'text-slate-500' : 'text-slate-100')}>
                    {l} {locked && <ProTag />}
                  </div>
                  <div className="text-xs text-slate-500">{d}</div>
                </button>
              ))}
            </div>
            {provider === 'google' ? (
              <label className="mt-4 flex items-center gap-3 text-xs text-slate-400">
                ความเร็ว
                <input type="range" min={0.8} max={1.3} step={0.05} value={tts.googleRate} onChange={(e) => patch({ googleRate: Number(e.target.value) })} className="flex-1 accent-[#ffd400]" />
                <span className="w-10 text-right text-slate-200">{tts.googleRate.toFixed(2)}×</span>
              </label>
            ) : (
              <label className="mt-4 flex items-center gap-3 text-xs text-slate-400">
                โมเดล
                <select value={tts.elevenModel} onChange={(e) => patch({ elevenModel: e.target.value })} className="h-8 flex-1 rounded-md border border-white/10 bg-ink-900 px-2 text-xs text-white">
                  <option value="eleven_v3">eleven_v3 (รองรับภาษาไทย)</option>
                  <option value="eleven_multilingual_v2">eleven_multilingual_v2</option>
                  <option value="eleven_flash_v2_5">eleven_flash_v2_5 (เร็ว ถูก)</option>
                </select>
              </label>
            )}
          </div>
          <div>
            <SectionLabel hint={loading ? 'กำลังโหลด…' : `${shown.length} เสียง`}>เสียงพากย์</SectionLabel>
            {!hasKey ? (
              <p className="text-sm text-red-300">ยังไม่ได้ใส่ API key ของ {provider === 'google' ? 'Google Cloud' : 'ElevenLabs'} ในหน้าตั้งค่า</p>
            ) : (
              <>
                <div className="mb-2 flex gap-1 rounded-lg border border-white/10 bg-ink-900 p-1">
                  {(
                    [
                      ['all', 'ทั้งหมด'],
                      ['male', 'ชาย'],
                      ['female', 'หญิง'],
                    ] as const
                  ).map(([k, l]) => (
                    <button key={k} type="button" onClick={() => setGender(k)} className={cx('flex-1 rounded-md px-3 py-1 text-xs', gender === k ? 'bg-white/10 text-white' : 'text-slate-400')}>
                      {l}
                    </button>
                  ))}
                </div>
                <select value={shown.some((v) => v.id === voiceId) ? voiceId : ''} onChange={(e) => setVoice(e.target.value)} className={INPUT}>
                  <option value="">{voiceId && !shown.some((v) => v.id === voiceId) ? `ใช้อยู่: ${voiceId}` : '— เลือกเสียง —'}</option>
                  {shown.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} · {v.gender === 'female' ? 'หญิง' : v.gender === 'male' ? 'ชาย' : ''} {v.detail}
                    </option>
                  ))}
                </select>
                <div className="mt-2 flex gap-2">
                  <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder={provider === 'google' ? 'หรือกรอกชื่อเสียงเอง เช่น th-TH-Chirp3-HD-Kore' : 'หรือกรอก voice id เอง'} spellCheck={false} className={cx(INPUT, 'h-9 font-mono text-xs placeholder:font-sans')} />
                  <Button size="sm" disabled={!manual.trim()} onClick={() => setVoice(manual.trim()).then(() => setManual(''))}>
                    ใช้ชื่อนี้
                  </Button>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <Button size="sm" onClick={listen} disabled={!voiceId || sampling}>
                    {sampling ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} ฟังเสียงตัวอย่าง
                  </Button>
                  {sample && sample.voice === voiceId && <audio controls autoPlay src={sample.url} className="h-8 min-w-0 flex-1" />}
                </div>
              </>
            )}
          </div>
        </div>
      </Panel>

      <Panel className="mb-5">
        {chosen.length === 0 && <div className="px-4 py-8 text-center text-sm text-slate-500">ยังไม่ได้เลือกบทเต็มในขั้นที่ 3</div>}
        {chosen.map((s) => (
          <div key={s.name} className="flex items-center gap-3 border-b border-white/6 px-4 py-2.5 text-[13px] last:border-0">
            <span className="w-28 shrink-0 truncate font-semibold text-slate-100">{s.id}</span>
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

const SHOW: { key: keyof ShowOptions; label: string }[] = [
  { key: 'subtitles', label: 'ซับคาราโอเกะ' },
  { key: 'topicCard', label: 'การ์ดหัวข้อ' },
  { key: 'cards', label: 'การ์ดบนภาพ' },
  { key: 'logo', label: 'โลโก้' },
];

function StepRender({ ep, cfg, selected, job, busy, guard, onEpisode, reloadCfg, renders, onRenders }: { ep: EpisodeView; cfg: SettingsView; selected: string[]; job: JobState; busy: boolean; guard: Guard; onEpisode: (e: EpisodeView) => void; reloadCfg: () => Promise<void>; renders: RenderResult['results']; onRenders: (r: RenderResult['results']) => void }) {
  const chosen = ep.scripts.filter((s) => selected.includes(s.name));
  const ready = chosen.filter((s) => s.voice);
  const byName = useMemo(() => new Map(renders.map((r) => [r.name, r])), [renders]);
  const canToggle = cfg.plan.renderToggles;
  const show = canToggle ? cfg.settings.show : { subtitles: true, topicCard: true, cards: true, logo: true };
  const [topic, setTopic] = useState(ep.topic ?? '');
  useEffect(() => setTopic(ep.topic ?? ''), [ep.topic]);

  const run = async () => {
    const r = await guard(() => api!.renderShorts(ep.dir, ready.map((s) => s.name)));
    if (r) {
      onRenders(r.results);
      onEpisode(r.episode);
    }
  };
  const setShow = async (k: keyof ShowOptions, v: boolean) => {
    await guard(() => api!.setSettings({ show: { [k]: v } }));
    await reloadCfg();
  };
  const saveTopic = async () => {
    const v = await guard(() => api!.setTopic(ep.dir, topic));
    if (v) onEpisode(v);
  };
  const topicFrom = { user: 'กรอกเอง', ai: 'AI เสนอตอนหาเรื่อง', tags: 'จากไฟล์ Writer' } as const;

  return (
    <>
      <Header
        n={5}
        title="ตัดต่อ"
        sub="ตัดภาพจากวิดีโอของตอนตามบท ลงจังหวะกับเสียงพากย์ แล้วใส่ซับ การ์ด และโลโก้"
        right={
          <Button onClick={() => api!.openPath(ep.out.video)}>
            <FolderOpen className="size-4" /> เปิดโฟลเดอร์คลิป
          </Button>
        }
      />
      <JobBar job={job} label={`ตัดต่อ${job.item ? ` ${job.item}` : ''}`} onCancel={() => api!.cancel('render')} />
      <Panel className="mb-5 grid gap-5 p-5 md:grid-cols-2">
        <div>
          <SectionLabel hint={canToggle ? undefined : <ProTag />}>สิ่งที่แสดงบนคลิป</SectionLabel>
          <div className={cx('grid grid-cols-2 gap-x-6 gap-y-2', !canToggle && 'pointer-events-none opacity-50')}>
            {SHOW.map((o) => (
              <div key={o.key} className="flex items-center gap-3 text-[13px] text-slate-200">
                <Toggle checked={show[o.key]} onChange={(v) => setShow(o.key, v)} label={o.label} />
                {o.label}
              </div>
            ))}
          </div>
          {!canToggle && <p className="mt-2 text-xs text-slate-500">แพ็กเกจ Basic ใช้เลย์เอาต์มาตรฐาน แสดงครบทุกส่วน</p>}
        </div>
        <div>
          <SectionLabel hint={ep.topicSource ? topicFrom[ep.topicSource] : 'ยังไม่มี จะใช้ชื่อจากบท'}>ข้อความการ์ดหัวข้อ</SectionLabel>
          <div className="flex gap-2">
            <input value={topic} onChange={(e) => setTopic(e.target.value.slice(0, 40))} placeholder="เช่น ไอโฟน 18 Pro" className={INPUT} />
            <Button onClick={saveTopic} disabled={topic.trim() === (ep.topic ?? '')}>
              บันทึก
            </Button>
          </div>
        </div>
      </Panel>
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
                  <span className="truncate text-[13px] font-semibold text-slate-100">{s.id}</span>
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
