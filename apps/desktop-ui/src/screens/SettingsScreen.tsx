import { Check, Coins, KeyRound, Lock } from 'lucide-react';
import { Badge, Button, Page, PageHeader, Panel, StepFooter } from '../components/ui';
import { t } from '../i18n';
import { cx } from '../lib/format';
import { useStore, type Plan } from '../state/store';

const PLANS: Plan[] = ['free', 'creator', 'pro'];
const KEYS = ['gemini', 'claude', 'elevenlabs'] as const;

export function SettingsScreen() {
  const { s, a } = useStore();
  const { account } = s;
  const isPro = account.plan === 'pro';

  return (
    <Page footer={<StepFooter onNext={() => a.go(s.source ? 'review' : 'import')} nextLabel={t.settings.backToWork} nextDisabled={false} />}>
      <PageHeader title={t.settings.title} subtitle={t.settings.subtitle} />

      <div className="max-w-4xl space-y-6">
        <Panel className="p-6">
          <h2 className="text-sm font-semibold text-white">{t.settings.account}</h2>
          <div className="mt-3 grid grid-cols-2 gap-4">
            <div className="rounded-lg bg-ink-900 px-4 py-3">
              <div className="text-xs text-slate-400">{t.settings.email}</div>
              <div className="mt-0.5 truncate text-sm font-medium text-white">{account.email}</div>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg bg-ink-900 px-4 py-3">
              <div>
                <div className="text-xs text-slate-400">
                  {t.settings.credits} · {t.settings.balance}
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-lg font-bold text-white tabular-nums">
                  <Coins size={16} className="text-brand" />
                  {isPro ? t.common.unlimited : account.credits}
                </div>
              </div>
              {!isPro && (
                <Button size="sm" onClick={() => a.addCredits(10)}>
                  {t.settings.topUp(10)}
                </Button>
              )}
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">{t.settings.memoryNote}</p>
        </Panel>

        <Panel className="p-6">
          <h2 className="text-sm font-semibold text-white">{t.settings.plan}</h2>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
            {PLANS.map((plan) => {
              const current = account.plan === plan;
              return (
                <div key={plan} className={cx('flex flex-col rounded-xl border p-4', current ? 'border-brand bg-brand/6' : 'border-white/8 bg-ink-900')}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-semibold text-white">{t.plans[plan].name}</div>
                    {current && (
                      <Badge tone="brand">
                        <Check size={11} />
                        {t.settings.currentPlan}
                      </Badge>
                    )}
                  </div>
                  <div className="mt-1 text-lg font-bold text-white">{t.plans[plan].price}</div>
                  <p className="mt-1 flex-1 text-xs leading-relaxed text-slate-400">{t.plans[plan].desc}</p>
                  <Button size="sm" className="mt-4" disabled={current} onClick={() => a.setPlan(plan)}>
                    {current ? t.settings.currentPlan : t.settings.switchTo}
                  </Button>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-slate-500">{t.settings.planNote}</p>
        </Panel>

        <Panel className="p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <KeyRound size={15} className="text-brand" />
              {t.settings.byok}
            </h2>
            {!isPro && (
              <Badge>
                <Lock size={11} />
                {t.settings.byokLocked}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">{t.settings.byokDesc}</p>
          {/* ช่องกรอกแบบ uncontrolled โดยตั้งใจ: ค่าไม่ถูกเก็บใน state และไม่ถูกส่งไปที่ใด */}
          <div className="mt-4 space-y-3">
            {KEYS.map((key) => (
              <div key={key} className="grid grid-cols-[180px_minmax(0,1fr)] items-center gap-3">
                <label htmlFor={`key-${key}`} className="text-[13px] font-medium text-slate-300">
                  {t.settings.keys[key]}
                </label>
                <input
                  id={`key-${key}`}
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={!isPro}
                  placeholder={t.settings.keyPlaceholder}
                  className="h-10 rounded-lg border border-white/10 bg-ink-900 px-3 font-mono text-sm text-white placeholder:text-slate-600 disabled:opacity-40"
                />
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">{t.settings.byokNote}</p>
        </Panel>

        <Panel className="flex items-center justify-between gap-4 p-6">
          <div>
            <h2 className="text-sm font-semibold text-white">{t.settings.language}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{t.settings.languageNote}</p>
          </div>
          <Badge className="h-7 px-3 text-xs">{t.settings.languageValue}</Badge>
        </Panel>
      </div>
    </Page>
  );
}
