import { useState } from 'react';
import { Braces, CircleCheck, Download, FolderOpen, Info, Lock, RefreshCw } from 'lucide-react';
import { BlueprintModal } from '../components/BlueprintModal';
import { Badge, Button, Page, PageHeader, Panel, ProgressBar, SectionLabel, StepFooter } from '../components/ui';
import type { Story } from '../data/sample';
import { t } from '../i18n';
import { cx, seconds1 } from '../lib/format';
import { useStore } from '../state/store';

function fileName(story: Story): string {
  return `PS012-S${story.index}_${story.topic.trim().replace(/\s+/g, '-') || story.id}.mp4`;
}

export function ExportScreen() {
  const { s, a, clips, blueprintFor } = useStore();
  const [jsonFor, setJsonFor] = useState<string | null>(null);
  const [browseNote, setBrowseNote] = useState(false);

  const rows = clips.map((story) => ({ story, ...blueprintFor(story), job: s.jobs[story.id] }));
  const exportable = rows.filter((r) => r.validation.ok);
  const pending = exportable.filter((r) => !r.job);
  const doneCount = rows.filter((r) => r.job?.status === 'done').length;
  const busy = rows.some((r) => r.job && r.job.status !== 'done');
  const isFree = s.account.plan === 'free';
  const sep = s.exportCfg.folder.includes('/') ? '/' : '\\';
  const jsonRow = rows.find((r) => r.story.id === jsonFor);

  return (
    <Page
      footer={
        <StepFooter
          onBack={() => a.go('style')}
          note={
            rows.length > 0 && doneCount === rows.length ? (
              <span className="flex items-center gap-1.5 text-emerald-300">
                <CircleCheck size={14} />
                {t.export.allDone}
              </span>
            ) : (
              t.export.summary(doneCount, rows.length)
            )
          }
        />
      }
    >
      <PageHeader step={6} title={t.export.title} subtitle={t.export.subtitle} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          <div className="mb-3 flex items-center justify-between gap-4">
            <h2 className="text-[13px] font-semibold text-slate-200">
              {t.export.queue} · {rows.length}
            </h2>
            <div className="flex items-center gap-3">
              {isFree && (
                <span className="flex items-center gap-2 text-xs text-slate-400">
                  <Lock size={13} />
                  {t.export.batchLocked}
                  <Button size="sm" onClick={() => a.go('settings')}>
                    {t.export.upgrade}
                  </Button>
                </span>
              )}
              <Button variant="primary" disabled={isFree || pending.length === 0} onClick={() => a.enqueue(pending.map((r) => r.story.id))}>
                <Download size={15} />
                {t.export.exportAll(pending.length)}
              </Button>
            </div>
          </div>

          <ul className="space-y-3">
            {rows.map(({ story, blueprint, validation, job }) => {
              const status = !validation.ok ? 'invalid' : (job?.status ?? 'idle');
              return (
                <li key={story.id}>
                  <Panel className="p-4">
                    {/* ปุ่มขึ้นบรรทัดใหม่เมื่อการ์ดแคบ เพื่อไม่ให้ชื่อคลิปถูกตัดเหลือไม่กี่ตัวอักษร */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-ink-700 text-sm font-bold text-white">
                        #{story.index}
                      </div>
                      <div className="min-w-[14rem] flex-1">
                        <div className="truncate text-sm font-semibold text-white">{story.title}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <span className="tabular-nums">{t.common.seconds(Number(seconds1(blueprint.duration_ms)))}</span>
                          <span>·</span>
                          <span>{t.export.fpsValue(blueprint.output.fps)}</span>
                          <span>·</span>
                          <span className="truncate font-mono">{fileName(story)}</span>
                        </div>
                      </div>
                      <Badge tone={status === 'done' ? 'green' : status === 'invalid' ? 'red' : status === 'rendering' ? 'brand' : 'neutral'}>
                        {t.export.status[status]}
                      </Badge>
                      <Button size="sm" variant="ghost" onClick={() => setJsonFor(story.id)} title={t.export.blueprintTitle}>
                        <Braces size={14} />
                        {t.export.blueprint}
                      </Button>
                      <Button
                        size="sm"
                        disabled={!validation.ok || (job !== undefined && job.status !== 'done')}
                        onClick={() => a.enqueue([story.id])}
                      >
                        {job?.status === 'done' ? <RefreshCw size={13} /> : <Download size={13} />}
                        {job?.status === 'done' ? t.export.exportAgain : t.export.exportOne}
                      </Button>
                    </div>
                    {job && (
                      <div className="mt-3 flex items-center gap-3">
                        <ProgressBar value={job.progress} className="flex-1" />
                        <span className="w-10 text-right text-xs text-slate-400 tabular-nums">{Math.round(job.progress)}%</span>
                      </div>
                    )}
                    {job?.status === 'done' && (
                      <div className="mt-2 truncate font-mono text-[11px] text-slate-500">
                        {t.export.savedTo} {s.exportCfg.folder}
                        {sep}
                        {fileName(story)}
                      </div>
                    )}
                  </Panel>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="space-y-4">
          <Panel className="space-y-5 p-5">
            <div>
              <SectionLabel>
                <label htmlFor="folder">{t.export.folder}</label>
              </SectionLabel>
              <div className="flex gap-2">
                <input
                  id="folder"
                  value={s.exportCfg.folder}
                  disabled={busy}
                  onChange={(e) => a.setExportCfg({ folder: e.target.value })}
                  className="h-10 min-w-0 flex-1 rounded-lg border border-white/10 bg-ink-900 px-3 font-mono text-xs text-white disabled:opacity-50"
                />
                <Button onClick={() => setBrowseNote(true)} aria-label={t.export.browse} title={t.export.browse}>
                  <FolderOpen size={15} />
                </Button>
              </div>
              {browseNote && <p className="mt-1.5 text-[11px] text-slate-500">{t.export.browseNote}</p>}
            </div>
            <div>
              <SectionLabel>{t.export.format}</SectionLabel>
              <div className="rounded-lg bg-ink-900 px-3 py-2.5 text-sm text-white">{t.export.resolution}</div>
            </div>
            <div>
              <SectionLabel>{t.export.fps}</SectionLabel>
              <div className="grid grid-cols-2 gap-2">
                {([30, 60] as const).map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    aria-pressed={s.exportCfg.fps === fps}
                    disabled={busy}
                    onClick={() => a.setExportCfg({ fps })}
                    className={cx(
                      'h-10 rounded-lg border text-sm font-medium disabled:opacity-50',
                      s.exportCfg.fps === fps ? 'border-brand bg-brand/10 text-brand' : 'border-white/10 text-slate-300 hover:bg-white/5',
                    )}
                  >
                    {t.export.fpsValue(fps)}
                  </button>
                ))}
              </div>
            </div>
          </Panel>

          {isFree && (
            <Panel className="border-brand/30 bg-brand/6 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-brand">
                <Info size={15} />
                {t.export.watermarkTitle}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{t.export.watermarkBody}</p>
            </Panel>
          )}

          <Button className="w-full" onClick={() => {
              a.setSource(null);
              a.go('import');
            }}>
            {t.export.newProject}
          </Button>
        </div>
      </div>

      {jsonRow && <BlueprintModal blueprint={jsonRow.blueprint} validation={jsonRow.validation} onClose={() => setJsonFor(null)} />}
    </Page>
  );
}
