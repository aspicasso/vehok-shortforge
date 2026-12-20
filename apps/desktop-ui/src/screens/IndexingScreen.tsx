import { useState } from 'react';
import { AudioLines, Captions, Check, Cloud, Cpu, Eye, Loader2, Scissors } from 'lucide-react';
import { ShotCard } from '../components/ShotCard';
import { Badge, Button, Page, PageHeader, Panel, ProgressBar, StepFooter } from '../components/ui';
import { t } from '../i18n';
import { cx } from '../lib/format';
import { useStagedProgress } from '../lib/useStagedProgress';
import { useStore } from '../state/store';

const STAGES = [
  { id: 'audio', icon: AudioLines, cloud: false, ms: 1100 },
  { id: 'transcribe', icon: Captions, cloud: false, ms: 2200 },
  { id: 'scenes', icon: Scissors, cloud: false, ms: 1700 },
  { id: 'vision', icon: Eye, cloud: true, ms: 2000 },
] as const;

type Filter = 'all' | 'unused' | 'used';

export function IndexingScreen() {
  const { s, a, shots, shotUsage } = useStore();
  const [filter, setFilter] = useState<Filter>('all');
  const staged = useStagedProgress(
    STAGES.map((x) => x.ms),
    a.setIndexed,
  );
  const progress = s.indexed ? STAGES.map(() => 100) : staged.progress;

  const visible = shots.filter((shot) => {
    const used = (shotUsage.get(shot.id)?.length ?? 0) > 0;
    return filter === 'all' || (filter === 'used' ? used : !used);
  });

  return (
    <Page
      footer={
        <StepFooter
          onBack={() => a.go('import')}
          onNext={() => a.go('script')}
          nextDisabled={!s.indexed}
          nextLabel={t.indexing.toScript}
        />
      }
    >
      <PageHeader
        step={2}
        title={t.indexing.title}
        subtitle={t.indexing.subtitle}
        right={
          !s.indexed && (
            <Button variant="primary" onClick={staged.start} disabled={staged.running}>
              {staged.running && <Loader2 size={15} className="animate-spin" />}
              {staged.running ? t.indexing.running : t.indexing.start}
            </Button>
          )
        }
      />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {STAGES.map((stage, i) => {
          const value = progress[i];
          const done = value >= 100;
          const Icon = stage.icon;
          return (
            <Panel key={stage.id} className={cx('p-4', value > 0 && !done && 'border-brand/40')}>
              <div className="flex items-center justify-between">
                <span
                  className={cx(
                    'flex h-9 w-9 items-center justify-center rounded-lg',
                    done ? 'bg-emerald-400/15 text-emerald-300' : 'bg-ink-700 text-slate-300',
                  )}
                >
                  {done ? <Check size={17} /> : <Icon size={17} />}
                </span>
                <Badge tone={stage.cloud ? 'blue' : 'neutral'}>
                  {stage.cloud ? <Cloud size={11} /> : <Cpu size={11} />}
                  {stage.cloud ? t.indexing.cloud : t.indexing.local}
                </Badge>
              </div>
              <div className="mt-3 text-sm font-semibold text-white">{t.indexing.stages[stage.id].title}</div>
              <div className="text-xs text-slate-400">{t.indexing.stages[stage.id].desc}</div>
              <div className="mt-3 flex items-center gap-3">
                <ProgressBar value={value} className="flex-1" />
                <span className="w-9 text-right text-xs text-slate-400 tabular-nums">{value}%</span>
              </div>
            </Panel>
          );
        })}
      </div>

      {s.indexed && (
        <div className="fade-up mt-8">
          <div className="mb-3 flex items-center justify-between gap-4">
            <div className="flex items-baseline gap-3">
              <h2 className="text-lg font-bold text-white">{t.indexing.shotIndex}</h2>
              <span className="text-sm text-slate-400">{t.indexing.shotCount(shots.length)}</span>
            </div>
            <div className="inline-flex rounded-lg border border-white/8 bg-ink-900 p-1">
              {(['all', 'unused', 'used'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={cx(
                    'h-8 rounded-md px-3 text-[13px] font-medium',
                    filter === f ? 'bg-ink-700 text-white' : 'text-slate-400 hover:text-white',
                  )}
                >
                  {f === 'all' ? t.indexing.filterAll : f === 'unused' ? t.indexing.filterUnused : t.indexing.filterUsed}
                </button>
              ))}
            </div>
          </div>
          <p className="mb-4 text-xs text-slate-500">{t.indexing.usageNote}</p>
          {visible.length === 0 ? (
            <Panel className="p-10 text-center text-sm text-slate-400">{t.indexing.empty}</Panel>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
              {visible.map((shot) => (
                <ShotCard key={shot.id} shot={shot} usedIn={shotUsage.get(shot.id)} />
              ))}
            </div>
          )}
        </div>
      )}
    </Page>
  );
}
