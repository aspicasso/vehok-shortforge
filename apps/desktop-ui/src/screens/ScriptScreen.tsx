import { BookOpen, Check, Coins, Flame, ListOrdered, Loader2, Mic, Scissors, Sparkles, Volume2 } from 'lucide-react';
import type { AudioMode, Template } from '@vehok/blueprint';
import { Badge, Button, Page, PageHeader, Panel, ProgressBar, SectionLabel, StepFooter } from '../components/ui';
import { AUDIO_MODES, TEMPLATES, VOICES } from '../data/sample';
import { t } from '../i18n';
import { cx } from '../lib/format';
import { useStagedProgress } from '../lib/useStagedProgress';
import { useStore } from '../state/store';

const TEMPLATE_ICONS: Record<Template, typeof Flame> = {
  viral_hook: Flame,
  documentary: BookOpen,
  knowledge_listicle: ListOrdered,
};
const MODE_ICONS: Record<AudioMode, typeof Mic> = { ai_rewrite_tts: Sparkles, original_recut: Scissors };
const GEN_STAGES = ['analyze', 'extract', 'write', 'match'] as const;

function optionClass(active: boolean) {
  return cx(
    'relative rounded-xl border p-4 text-left transition-colors',
    active ? 'border-brand bg-brand/8' : 'border-white/8 bg-ink-850 hover:border-white/25',
  );
}

export function ScriptScreen() {
  const { s, a } = useStore();
  const { gen, account } = s;
  const isRewrite = gen.audioMode === 'ai_rewrite_tts';
  const staged = useStagedProgress([900, 1300, 1800, 1000], () => {
    a.generate();
    a.go('review');
  });

  return (
    <Page
      footer={
        <StepFooter
          onBack={() => a.go('indexing')}
          onNext={() => a.go('review')}
          nextDisabled={!s.generated || staged.running}
          nextLabel={t.script.toReview}
          note={s.generated ? t.script.generatedNote(s.stories.length) : undefined}
        />
      }
    >
      <PageHeader step={3} title={t.script.title} subtitle={t.script.subtitle} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-7">
          <div>
            <SectionLabel>{t.script.template}</SectionLabel>
            <div className="grid grid-cols-3 gap-3">
              {TEMPLATES.map((id) => {
                const Icon = TEMPLATE_ICONS[id];
                const active = gen.template === id;
                return (
                  <button key={id} type="button" aria-pressed={active} onClick={() => a.setGen({ template: id })} className={optionClass(active)}>
                    <Icon size={20} className={active ? 'text-brand' : 'text-slate-400'} />
                    <div className="mt-2 text-sm font-semibold text-white">{t.script.templates[id].name}</div>
                    <div className="mt-0.5 text-xs text-slate-400">{t.script.templates[id].desc}</div>
                    <Badge className="mt-3">{t.script.templates[id].len}</Badge>
                    {active && <Check size={16} className="absolute top-3 right-3 text-brand" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <SectionLabel>{t.script.audioMode}</SectionLabel>
            <div className="grid grid-cols-2 gap-3">
              {AUDIO_MODES.map((id) => {
                const Icon = MODE_ICONS[id];
                const active = gen.audioMode === id;
                return (
                  <button key={id} type="button" aria-pressed={active} onClick={() => a.setGen({ audioMode: id })} className={optionClass(active)}>
                    <Icon size={20} className={active ? 'text-brand' : 'text-slate-400'} />
                    <div className="mt-2 text-sm font-semibold text-white">{t.script.modes[id].name}</div>
                    <div className="mt-0.5 text-xs text-slate-400">{t.script.modes[id].desc}</div>
                    <Badge tone={id === 'ai_rewrite_tts' ? 'brand' : 'neutral'} className="mt-3">
                      {t.script.modes[id].tag}
                    </Badge>
                    {active && <Check size={16} className="absolute top-3 right-3 text-brand" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <SectionLabel hint={isRewrite ? undefined : t.script.voiceDisabled}>{t.script.voice}</SectionLabel>
            <div className={cx('grid grid-cols-2 gap-3', !isRewrite && 'pointer-events-none opacity-40')}>
              {VOICES.map((voice) => {
                const active = gen.voiceId === voice.id;
                return (
                  <button
                    key={voice.id}
                    type="button"
                    aria-pressed={active}
                    disabled={!isRewrite}
                    onClick={() => a.setGen({ voiceId: voice.id })}
                    className={cx(optionClass(active), 'flex items-center gap-3 py-3')}
                  >
                    <span
                      className={cx(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
                        active ? 'bg-brand text-black' : 'bg-ink-700 text-slate-300',
                      )}
                    >
                      <Mic size={17} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-white">{voice.name}</span>
                      <span className="block truncate text-xs text-slate-400">{t.script.voiceTones[voice.tone]}</span>
                    </span>
                    <span className="flex items-center gap-1 text-[11px] text-slate-500" title={t.script.listenNote}>
                      <Volume2 size={13} />
                      {t.script.listen}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <SectionLabel hint={t.script.countValue(gen.count)}>
              <label htmlFor="count">{t.script.count}</label>
            </SectionLabel>
            <div className="flex items-center gap-4">
              <span className="text-xs text-slate-500">5</span>
              <input
                id="count"
                type="range"
                min={5}
                max={10}
                step={1}
                value={gen.count}
                onChange={(e) => a.setGen({ count: Number(e.target.value) })}
                className="flex-1 accent-[#FFD400]"
              />
              <span className="text-xs text-slate-500">10</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">{t.script.lengthRule}</p>
          </div>
        </div>

        <div className="space-y-4">
          <Panel className="p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Coins size={16} className="text-brand" />
              {t.script.creditTitle}
            </div>
            <ul className="mt-3 space-y-2.5">
              {t.script.creditRules.map((rule) => (
                <li key={rule} className="flex gap-2.5 text-[13px] text-slate-300">
                  <Check size={14} className="mt-1 shrink-0 text-emerald-300" />
                  {rule}
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-center justify-between rounded-lg bg-ink-900 px-3 py-2.5">
              <span className="text-xs text-slate-400">{t.script.creditBalance}</span>
              <span className="text-lg font-bold text-white tabular-nums">
                {account.plan === 'pro' ? t.common.unlimited : account.credits}
              </span>
            </div>
          </Panel>

          <Panel className="p-5">
            {staged.running ? (
              <div className="space-y-3">
                {GEN_STAGES.map((id, i) => (
                  <div key={id}>
                    <div className="mb-1.5 flex justify-between gap-3 text-xs">
                      <span className="text-slate-300">{t.script.genStages[id]}</span>
                      <span className="text-slate-400 tabular-nums">{staged.progress[i]}%</span>
                    </div>
                    <ProgressBar value={staged.progress[i]} />
                  </div>
                ))}
              </div>
            ) : (
              <Button variant="primary" className="w-full" onClick={staged.start}>
                <Sparkles size={16} />
                {s.generated ? t.script.regenerate : t.script.generate}
              </Button>
            )}
            {staged.running && (
              <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
                <Loader2 size={13} className="animate-spin" />
                {t.script.generating}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </Page>
  );
}
