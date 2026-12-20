import type { ReactNode } from 'react';
import {
  Captions,
  Check,
  Coins,
  Crown,
  Download,
  ListChecks,
  Lock,
  LogOut,
  ScanSearch,
  Settings,
  Sparkles,
  Upload,
} from 'lucide-react';
import { SAMPLE_PROJECT } from '../data/sample';
import { t } from '../i18n';
import { cx } from '../lib/format';
import { STEP_SCREENS, useStore, type StepScreen } from '../state/store';
import { Badge, Button } from './ui';

const STEP_ICONS: Record<StepScreen, typeof Upload> = {
  import: Upload,
  indexing: ScanSearch,
  script: Sparkles,
  review: ListChecks,
  style: Captions,
  export: Download,
};

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#FFD400" />
      <rect x="11" y="5" width="10" height="22" rx="2.5" fill="#0b0d12" />
      <path d="M14.2 12.2v7.6l5.2-3.8z" fill="#FFD400" />
    </svg>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { s, a, canEnter, clips } = useStore();
  const { account } = s;

  const isDone = (screen: StepScreen): boolean => {
    switch (screen) {
      case 'import':
        return s.source !== null;
      case 'indexing':
        return s.indexed;
      case 'script':
        return s.generated;
      case 'review':
        return clips.length > 0;
      case 'style':
        return Object.keys(s.jobs).length > 0;
      case 'export':
        return clips.length > 0 && clips.every((c) => s.jobs[c.id]?.status === 'done');
    }
  };

  return (
    // หน้าต่างแคบกว่า 1280px (xl): แถบซ้ายเหลือแค่ไอคอน เพื่อให้เนื้อหาไม่ล้นจอ
    <div className="flex h-full min-w-0">
      <aside className="flex w-[72px] shrink-0 flex-col border-r border-white/8 bg-ink-900 xl:w-64">
        <div className="flex h-14 items-center justify-center gap-2.5 border-b border-white/8 px-3 xl:justify-start xl:px-5">
          <Logo size={28} />
          <span className="hidden text-[15px] font-bold tracking-tight text-white xl:inline">{t.app.name}</span>
        </div>

        <nav className="flex-1 overflow-auto px-3 py-4" aria-label={t.nav.workflow}>
          <div className="hidden px-2 pb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase xl:block">{t.nav.workflow}</div>
          <ol className="space-y-1">
            {STEP_SCREENS.map((screen, i) => {
              const Icon = STEP_ICONS[screen];
              const enabled = canEnter(screen);
              const active = s.screen === screen;
              const done = isDone(screen);
              return (
                <li key={screen}>
                  <button
                    type="button"
                    disabled={!enabled}
                    title={enabled ? `${i + 1}. ${t.steps[screen].title}` : t.nav.locked}
                    aria-label={`${i + 1}. ${t.steps[screen].title}`}
                    aria-current={active ? 'step' : undefined}
                    onClick={() => a.go(screen)}
                    className={cx(
                      'flex w-full items-center justify-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors xl:justify-start',
                      active ? 'bg-white/8' : enabled ? 'hover:bg-white/5' : 'opacity-40',
                    )}
                  >
                    <span
                      className={cx(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold',
                        active
                          ? 'bg-brand text-black'
                          : done
                            ? 'bg-emerald-400/15 text-emerald-300'
                            : 'bg-ink-700 text-slate-300',
                      )}
                    >
                      {done && !active ? <Check size={15} /> : enabled ? <Icon size={15} /> : <Lock size={13} />}
                    </span>
                    <span className="hidden min-w-0 xl:block">
                      <span className={cx('block text-[13px] font-semibold', active ? 'text-white' : 'text-slate-200')}>
                        {i + 1}. {t.steps[screen].title}
                      </span>
                      <span className="block truncate text-[11px] text-slate-500">{t.steps[screen].desc}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="space-y-1 border-t border-white/8 p-3">
          <button
            type="button"
            onClick={() => a.go('settings')}
            title={t.nav.settings}
            aria-label={t.nav.settings}
            className={cx(
              'flex w-full items-center justify-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-medium xl:justify-start',
              s.screen === 'settings' ? 'bg-white/8 text-white' : 'text-slate-300 hover:bg-white/5',
            )}
          >
            <Settings size={16} />
            <span className="hidden xl:inline">{t.nav.settings}</span>
          </button>
          <div className="hidden px-2.5 pt-1 text-[11px] text-slate-600 xl:block">{t.app.mockBadge}</div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-white/8 bg-ink-900 px-5 xl:px-8">
          <div className="min-w-0 truncate text-sm text-slate-400">
            {s.source ? <span className="text-slate-200">{SAMPLE_PROJECT.title}</span> : t.nav.noProject}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={() => a.go('settings')}
              className="flex h-9 items-center gap-2 rounded-lg border border-white/10 bg-ink-800 px-3 text-sm hover:bg-ink-700"
            >
              <Coins size={15} className="text-brand" />
              <span className="font-semibold text-white tabular-nums">
                {account.plan === 'pro' ? t.common.unlimited : account.credits}
              </span>
              <span className="text-slate-400">{t.common.credits}</span>
            </button>
            <Badge tone={account.plan === 'free' ? 'neutral' : 'brand'} className="h-7 px-2.5 text-xs">
              {account.plan !== 'free' && <Crown size={12} />}
              {t.plans[account.plan].name}
            </Badge>
            <span className="hidden max-w-44 truncate text-xs text-slate-400 lg:inline">{account.email}</span>
            <Button variant="ghost" size="sm" onClick={a.logout} aria-label={t.nav.logout} title={t.nav.logout}>
              <LogOut size={15} />
            </Button>
          </div>
        </header>
        <main className="flex min-h-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
