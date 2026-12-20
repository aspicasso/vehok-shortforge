import { useMemo, useState } from 'react';
import { Braces, CircleCheck, Pause, Play, RotateCcw, Ruler, TriangleAlert } from 'lucide-react';
import type { Layout } from '@vehok/blueprint';
import { BlueprintModal } from '../components/BlueprintModal';
import { ScaledPreview } from '../components/ShortPreview';
import { Button, Page, PageHeader, Panel, SectionLabel, StepFooter, Toggle } from '../components/ui';
import { BRAND_COLORS, FONTS, LAYOUTS } from '../data/sample';
import { t } from '../i18n';
import { cx, seconds1 } from '../lib/format';
import { usePlayer } from '../lib/usePlayer';
import { useStore } from '../state/store';

/** ภาพย่อของเลย์เอาต์ (วาดด้วย div ล้วน) */
function LayoutThumb({ layout, color }: { layout: Layout; color: string }) {
  const frame = 'relative h-16 w-9 shrink-0 overflow-hidden rounded bg-ink-950 ring-1 ring-white/15';
  const pic = 'absolute bg-sky-700/70';
  const sub = <span className="absolute inset-x-1.5 h-[3px] rounded bg-white/80" style={{ top: '80%' }} />;
  switch (layout) {
    case 'plainsight_v3_3':
      return (
        <span className={frame}>
          <span className="absolute top-[6%] left-[6%] h-[5%] w-[55%] rounded-[1px]" style={{ background: color }} />
          <span className="absolute top-[3%] right-[4%] h-[10%] w-[18%] rounded-full bg-white/80" />
          <span className={cx(pic, 'inset-x-0 top-[16%] h-[56%]')} />
          {sub}
        </span>
      );
    case 'full_crop':
      return (
        <span className={frame}>
          <span className={cx(pic, 'inset-0')} />
          {sub}
        </span>
      );
    case 'blur_background':
      return (
        <span className={frame}>
          <span className="absolute inset-0 bg-sky-900/60" />
          <span className={cx(pic, 'inset-x-0 top-[34%] h-[32%]')} />
          {sub}
        </span>
      );
    case 'top_title_bar':
      return (
        <span className={frame}>
          <span className={cx(pic, 'inset-x-0 top-[16%] bottom-0')} />
          <span className="absolute inset-x-0 top-0 h-[16%]" style={{ background: color }} />
          {sub}
        </span>
      );
  }
}

export function StyleScreen() {
  const { s, a, clips, shotsById, blueprintFor } = useStore();
  const [guides, setGuides] = useState(false);
  const [showJson, setShowJson] = useState(false);

  const story = clips.find((c) => c.id === s.activeStoryId) ?? clips[0];
  const built = useMemo(
    () => (story ? blueprintFor(story) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [story, s.styling, s.gen, s.exportCfg.fps, s.account.plan, s.source],
  );
  const duration = built?.blueprint.duration_ms ?? 1;
  const player = usePlayer(duration, story?.id ?? '');

  if (!story || !built) {
    return (
      <Page>
        <PageHeader step={5} title={t.style.title} subtitle={t.style.subtitle} />
        <Panel className="max-w-xl p-8 text-center">
          <p className="text-sm text-slate-300">{t.style.empty}</p>
          <Button className="mt-4" onClick={() => a.go('review')}>
            {t.style.backToReview}
          </Button>
        </Panel>
      </Page>
    );
  }

  const { blueprint, validation } = built;
  const voiceMs = blueprint.audio.voice_duration_ms;
  const { styling } = s;
  const isCustomColor = !BRAND_COLORS.includes(styling.brandColor.toUpperCase());

  return (
    <Page footer={<StepFooter onBack={() => a.go('review')} onNext={() => a.go('export')} nextLabel={t.style.toExport} />}>
      <PageHeader step={5} title={t.style.title} subtitle={t.style.subtitle} />

      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-[280px_minmax(0,1fr)] lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)] xl:gap-6">
        <div className="space-y-5">
          <Panel className="p-4">
            <SectionLabel>{t.style.layout}</SectionLabel>
            <div className="space-y-2">
              {LAYOUTS.map((id) => {
                const active = styling.layout === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => a.setStyling({ layout: id })}
                    className={cx(
                      'flex w-full items-center gap-3 rounded-lg border p-2.5 text-left',
                      active ? 'border-brand bg-brand/8' : 'border-white/8 hover:border-white/25',
                    )}
                  >
                    <LayoutThumb layout={id} color={styling.brandColor} />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-white">{t.style.layouts[id].name}</span>
                      <span className="block text-[11px] leading-snug text-slate-400">{t.style.layouts[id].desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel className="space-y-5 p-4">
            <div>
              <SectionLabel hint={<span className="font-mono">{styling.brandColor.toUpperCase()}</span>}>{t.style.brandColor}</SectionLabel>
              <div className="flex flex-wrap items-center gap-2">
                {BRAND_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    aria-pressed={styling.brandColor.toUpperCase() === c}
                    onClick={() => a.setStyling({ brandColor: c })}
                    className={cx(
                      'h-8 w-8 rounded-full border-2',
                      styling.brandColor.toUpperCase() === c ? 'border-white' : 'border-transparent ring-1 ring-white/15',
                    )}
                    style={{ background: c }}
                  />
                ))}
                <label
                  className={cx(
                    'ml-1 flex h-8 cursor-pointer items-center gap-2 rounded-full border px-2.5 text-xs text-slate-300',
                    isCustomColor ? 'border-white' : 'border-white/15',
                  )}
                >
                  <input
                    type="color"
                    value={styling.brandColor}
                    onChange={(e) => a.setStyling({ brandColor: e.target.value.toUpperCase() })}
                    className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                  {t.style.customColor}
                </label>
              </div>
            </div>

            <div>
              <SectionLabel>{t.style.font}</SectionLabel>
              <div className="grid grid-cols-3 gap-2">
                {FONTS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={styling.font === f}
                    onClick={() => a.setStyling({ font: f })}
                    className={cx(
                      'rounded-lg border px-2 py-2 text-center',
                      styling.font === f ? 'border-brand bg-brand/8' : 'border-white/8 hover:border-white/25',
                    )}
                  >
                    <span className="block text-lg leading-tight font-bold text-white" style={{ fontFamily: `'${f}'` }}>
                      กขค
                    </span>
                    <span className="block text-[11px] text-slate-400">{f}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-500">{t.style.fontNote}</p>
            </div>

            <div>
              <SectionLabel>
                <label htmlFor="topic">{t.style.topic}</label>
              </SectionLabel>
              <input
                id="topic"
                value={story.topic}
                maxLength={40}
                onChange={(e) => a.setTopic(story.id, e.target.value)}
                placeholder={t.style.topicPlaceholder}
                className="h-10 w-full rounded-lg border border-white/10 bg-ink-900 px-3 text-sm text-white placeholder:text-slate-600"
              />
              <p className="mt-1.5 text-[11px] text-slate-500">{t.style.topicHint}</p>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[13px] font-semibold text-slate-200">{t.style.cc}</div>
                <div className="text-[11px] text-slate-500">{t.style.ccDesc}</div>
              </div>
              <Toggle checked={styling.ccEnabled} onChange={(v) => a.setStyling({ ccEnabled: v })} label={t.style.cc} />
            </div>
          </Panel>
        </div>

        <Panel className="min-w-0 p-5">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-semibold text-slate-400">{t.style.clip}</span>
            {clips.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={c.id === story.id}
                onClick={() => a.setActiveStory(c.id)}
                className={cx(
                  'h-8 max-w-56 truncate rounded-lg border px-3 text-[13px] font-medium',
                  c.id === story.id ? 'border-brand bg-brand/10 text-brand' : 'border-white/10 text-slate-300 hover:bg-white/5',
                )}
              >
                #{c.index} {c.topic || c.title}
              </button>
            ))}
          </div>

          <div className="h-[calc(100vh-25rem)] min-h-[420px]">
            <ScaledPreview bp={blueprint} shots={shotsById} timeMs={player.timeMs} guides={guides} />
          </div>

          <div className="mt-4 flex items-center gap-3">
            <Button variant="primary" size="sm" onClick={player.toggle} aria-label={player.playing ? t.style.pause : t.style.play}>
              {player.playing ? <Pause size={15} /> : <Play size={15} />}
              {player.playing ? t.style.pause : t.style.play}
            </Button>
            <Button size="sm" onClick={() => player.seek(0)} aria-label={t.style.restart} title={t.style.restart}>
              <RotateCcw size={14} />
            </Button>
            <div className="relative flex-1">
              <input
                type="range"
                min={0}
                max={duration}
                step={10}
                value={player.timeMs}
                aria-label={t.style.total}
                onChange={(e) => {
                  player.pause();
                  player.seek(Number(e.target.value));
                }}
                className="w-full accent-[#FFD400]"
              />
              <span
                className="pointer-events-none absolute top-full text-[10px] whitespace-nowrap text-slate-500"
                style={{ left: `${(voiceMs / duration) * 100}%`, transform: 'translateX(-50%)' }}
              >
                ▲ {t.style.endHold}
              </span>
            </div>
            <span className="w-24 text-right font-mono text-xs text-slate-300 tabular-nums">
              {seconds1(player.timeMs)} / {seconds1(duration)}
            </span>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                {t.style.voice} {t.common.seconds(Number(seconds1(voiceMs)))}
              </span>
              <span>
                {t.style.endHold} {t.common.seconds(blueprint.end_hold.duration_ms / 1000)}
              </span>
              <span className={cx('flex items-center gap-1.5', validation.ok ? 'text-emerald-300' : 'text-red-300')}>
                {validation.ok ? <CircleCheck size={13} /> : <TriangleAlert size={13} />}
                {validation.ok ? t.style.blueprintOk : t.style.blueprintBad}
              </span>
            </div>
            <div className="flex gap-2">
              {styling.layout === 'plainsight_v3_3' && (
                <Button size="sm" aria-pressed={guides} onClick={() => setGuides((g) => !g)} className={guides ? 'border-sky-400 text-sky-300' : ''}>
                  <Ruler size={14} />
                  {t.style.guides}
                </Button>
              )}
              <Button size="sm" onClick={() => setShowJson(true)}>
                <Braces size={14} />
                {t.style.viewBlueprint}
              </Button>
            </div>
          </div>
        </Panel>
      </div>

      {showJson && <BlueprintModal blueprint={blueprint} validation={validation} onClose={() => setShowJson(false)} />}
    </Page>
  );
}
