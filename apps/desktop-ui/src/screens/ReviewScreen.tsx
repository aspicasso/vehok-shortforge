import { useState } from 'react';
import { ArrowLeftRight, Coins, Lock, LockOpen, TriangleAlert } from 'lucide-react';
import { MAX_VOICE_MS } from '@vehok/blueprint';
import { ShotArt } from '../components/ShotArt';
import { ShotCard, usageLabel } from '../components/ShotCard';
import { Badge, Button, Modal, Page, PageHeader, Panel, StepFooter } from '../components/ui';
import type { Story } from '../data/sample';
import { t } from '../i18n';
import { clock, cx, seconds1 } from '../lib/format';
import { estimateVoiceMs } from '../lib/timing';
import { useStore } from '../state/store';

function scoreTone(score: number): string {
  if (score >= 88) return 'text-emerald-300 bg-emerald-400/12 border-emerald-400/30';
  if (score >= 78) return 'text-brand bg-brand/10 border-brand/30';
  return 'text-slate-300 bg-white/5 border-white/15';
}

export function ReviewScreen() {
  const { s, a, clips, shotsById, shotUsage, shots } = useStore();
  const [swap, setSwap] = useState<{ paragraphId: string; slot: number } | null>(null);
  const [noCredits, setNoCredits] = useState(false);

  const story = s.stories.find((st) => st.id === s.activeStoryId) ?? s.stories[0];
  const isPro = s.account.plan === 'pro';
  const pendingUnlock = s.stories.filter((st) => st.selected && !st.unlocked);

  const unlock = (id: string) => {
    if (!a.unlock(id)) setNoCredits(true);
  };
  const unlockPending = () => {
    // หักเครดิตทีละเรื่อง ถ้าเครดิตหมดกลางทางจะหยุดและแจ้งเตือน
    let budget = isPro ? Infinity : s.account.credits;
    for (const st of pendingUnlock) {
      if (budget < 1) {
        setNoCredits(true);
        break;
      }
      a.unlock(st.id);
      budget -= 1;
    }
  };

  if (!story) return null;
  const voiceMs = estimateVoiceMs(story.paragraphs.map((p) => p.text));
  const tooLong = voiceMs > MAX_VOICE_MS;

  return (
    <Page
      footer={
        <StepFooter
          onBack={() => a.go('script')}
          onNext={() => a.go('style')}
          nextDisabled={clips.length === 0}
          nextLabel={t.review.toStyle}
          note={clips.length === 0 ? t.review.needOne : t.review.selectedCount(clips.length)}
        />
      }
    >
      <PageHeader
        step={4}
        title={t.review.title}
        subtitle={t.review.subtitle}
        right={
          pendingUnlock.length > 0 && (
            <Button onClick={unlockPending}>
              <LockOpen size={15} />
              {t.review.unlockAll(pendingUnlock.length)}
            </Button>
          )
        }
      />

      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-[280px_minmax(0,1fr)] lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)] xl:gap-6">
        <div>
          <div className="mb-2 text-[13px] font-semibold text-slate-200">
            {t.review.stories} · {s.stories.length}
          </div>
          <ul className="space-y-2">
            {s.stories.map((st) => (
              <StoryRow key={st.id} story={st} active={st.id === story.id} onOpen={() => a.setActiveStory(st.id)} onToggle={() => a.toggleSelected(st.id)} />
            ))}
          </ul>
        </div>

        <Panel className="min-w-0 p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{t.common.shortNo(story.index)}</Badge>
                <Badge tone={s.gen.audioMode === 'ai_rewrite_tts' ? 'brand' : 'neutral'}>
                  {s.gen.audioMode === 'ai_rewrite_tts' ? t.review.modeBNote : t.review.modeANote}
                </Badge>
                <Badge tone={story.unlocked ? 'green' : 'neutral'}>
                  {story.unlocked ? <LockOpen size={11} /> : <Lock size={11} />}
                  {story.unlocked ? t.review.unlocked : t.review.locked}
                </Badge>
              </div>
              <h2 className="mt-2 text-xl font-bold text-white">{story.title}</h2>
              <p className="mt-1 text-xs text-slate-400">
                {t.review.why}: {story.reason}
              </p>
            </div>
            <div className={cx('shrink-0 rounded-xl border px-4 py-2 text-center', scoreTone(story.viralScore))}>
              <div className="text-2xl leading-tight font-bold tabular-nums">{story.viralScore}</div>
              <div className="text-[10px] font-medium tracking-wide uppercase opacity-80">{t.review.viralScore}</div>
            </div>
          </div>

          <div className={cx('mt-4 flex items-center gap-2 text-xs', tooLong ? 'text-red-300' : 'text-slate-400')}>
            {tooLong && <TriangleAlert size={14} />}
            {t.review.estDuration}: <span className="font-semibold tabular-nums">{t.common.seconds(Number(seconds1(voiceMs)))}</span>
            {tooLong && <span>· {t.review.tooLong}</span>}
          </div>

          {story.unlocked ? (
            <ol className="mt-5 space-y-4">
              {story.paragraphs.map((p, i) => (
                <li key={p.id} className="grid grid-cols-1 gap-4 rounded-xl lg:grid-cols-[minmax(0,1fr)_200px] xl:grid-cols-[minmax(0,1fr)_230px] border border-white/8 bg-ink-900 p-4">
                  <div className="min-w-0">
                    <label htmlFor={`${story.id}-${p.id}`} className="text-xs font-semibold text-slate-400">
                      {t.review.paragraph(i + 1)}
                    </label>
                    <textarea
                      id={`${story.id}-${p.id}`}
                      value={p.text}
                      rows={3}
                      onChange={(e) => a.editParagraph(story.id, p.id, e.target.value)}
                      className="mt-1.5 w-full resize-y rounded-lg border border-white/10 bg-ink-850 p-3 text-sm leading-relaxed text-white"
                    />
                    {p.card && (
                      <div className="mt-2 flex items-center gap-2 text-xs text-slate-400">
                        <Badge tone="blue">{t.review.infoCard}</Badge>
                        <span className="font-semibold text-brand">{p.card.heading}</span>
                        <span className="truncate">{p.card.body}</span>
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-400">{t.review.matchedShot}</div>
                    {p.shotIds.map((shotId, slot) => {
                      const shot = shotsById.get(shotId);
                      if (!shot) return null;
                      const others = (shotUsage.get(shotId) ?? []).filter((n) => n !== story.index);
                      return (
                        <div key={slot} className="mt-1.5">
                          <ShotArt shot={shot} className="aspect-video w-full rounded-lg" />
                          <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-400">{shot.description}</p>
                          {others.length > 0 && (
                            <Badge tone="brand" className="mt-1">
                              <TriangleAlert size={11} />
                              {t.review.usedElsewhere(usageLabel(others) ?? '')}
                            </Badge>
                          )}
                          <Button size="sm" className="mt-2 w-full" onClick={() => setSwap({ paragraphId: p.id, slot })}>
                            <ArrowLeftRight size={13} />
                            {t.review.swap}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <div className="relative mt-5">
              <div className="pointer-events-none space-y-3 opacity-60 select-none" aria-hidden="true">
                <p className="rounded-xl border border-white/8 bg-ink-900 p-4 text-sm text-slate-200">{story.paragraphs[0]?.text}</p>
                {story.paragraphs.slice(1).map((p) => (
                  <p key={p.id} className="rounded-xl border border-white/8 bg-ink-900 p-4 text-sm text-slate-200 blur-[5px]">
                    {p.text}
                  </p>
                ))}
              </div>
              <div className="absolute inset-x-0 bottom-0 flex flex-col items-center rounded-xl bg-gradient-to-t from-ink-850 via-ink-850/95 to-transparent px-6 pt-16 pb-6 text-center">
                <Lock size={22} className="text-brand" />
                <div className="mt-2 text-base font-semibold text-white">{t.review.lockedTitle}</div>
                <div className="mt-1 text-xs text-slate-400">{t.review.lockedBody}</div>
                <Button variant="primary" className="mt-4" onClick={() => unlock(story.id)}>
                  <Coins size={15} />
                  {isPro ? t.review.unlockFree : t.review.unlock}
                </Button>
              </div>
            </div>
          )}
        </Panel>
      </div>

      {swap && (
        <Modal title={t.review.pickShot} hint={t.review.pickShotHint} onClose={() => setSwap(null)} wide>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
            {shots.map((shot) => {
              const current = story.paragraphs.find((p) => p.id === swap.paragraphId)?.shotIds[swap.slot] === shot.id;
              const inThisStory = story.paragraphs.some((p) => p.shotIds.includes(shot.id));
              const others = (shotUsage.get(shot.id) ?? []).filter((n) => n !== story.index);
              return (
                <ShotCard
                  key={shot.id}
                  shot={shot}
                  usedIn={others}
                  highlight={current}
                  note={current ? t.review.current : inThisStory ? t.review.usedHere : undefined}
                  onClick={() => {
                    a.swapShot(story.id, swap.paragraphId, swap.slot, shot.id);
                    setSwap(null);
                  }}
                />
              );
            })}
          </div>
        </Modal>
      )}

      {noCredits && (
        <Modal title={t.review.noCredits} onClose={() => setNoCredits(false)}>
          <p className="text-sm text-slate-300">{t.review.noCreditsBody}</p>
          <div className="mt-5 flex justify-end gap-3">
            <Button onClick={() => setNoCredits(false)}>{t.common.close}</Button>
            <Button variant="primary" onClick={() => a.go('settings')}>
              {t.review.goSettings}
            </Button>
          </div>
        </Modal>
      )}
    </Page>
  );
}

function StoryRow({ story, active, onOpen, onToggle }: { story: Story; active: boolean; onOpen: () => void; onToggle: () => void }) {
  const voiceMs = estimateVoiceMs(story.paragraphs.map((p) => p.text));
  return (
    <li
      className={cx(
        'flex items-stretch rounded-xl border transition-colors',
        active ? 'border-brand bg-brand/6' : 'border-white/8 bg-ink-850 hover:border-white/25',
      )}
    >
      <label className="flex cursor-pointer items-center pr-1 pl-3" title={t.review.select}>
        <input
          type="checkbox"
          checked={story.selected}
          onChange={onToggle}
          aria-label={`${t.review.select}: ${story.title}`}
          className="h-4 w-4 accent-[#FFD400]"
        />
      </label>
      <button type="button" onClick={onOpen} aria-current={active} className="flex min-w-0 flex-1 items-center gap-3 py-3 pr-3 pl-2 text-left">
        <span className={cx('flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg border', scoreTone(story.viralScore))}>
          <span className="text-base leading-none font-bold tabular-nums">{story.viralScore}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[13px] leading-snug font-semibold text-white">{story.title}</span>
          <span className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
            <span className="tabular-nums">{clock(voiceMs + 2000)}</span>
            {story.unlocked ? (
              <span className="flex items-center gap-1 text-emerald-300">
                <LockOpen size={11} />
                {t.review.unlocked}
              </span>
            ) : (
              <span className="flex items-center gap-1">
                <Lock size={11} />
                {t.review.locked}
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  );
}
