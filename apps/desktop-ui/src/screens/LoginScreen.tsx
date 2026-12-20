import { useState } from 'react';
import { Check } from 'lucide-react';
import { Logo } from '../components/Shell';
import { Button } from '../components/ui';
import { t } from '../i18n';
import { cx } from '../lib/format';
import { useStore, type Plan } from '../state/store';

const PLANS: Plan[] = ['free', 'creator', 'pro'];
const inputClass =
  'h-10 w-full rounded-lg border border-white/10 bg-ink-900 px-3 text-sm text-white placeholder:text-slate-600';

export function LoginScreen() {
  const { a } = useStore();
  const [email, setEmail] = useState<string>(t.login.demoEmail);
  const [plan, setPlan] = useState<Plan>('creator');

  return (
    <div className="flex h-full items-center justify-center overflow-auto p-8">
      <div className="grid w-full max-w-4xl grid-cols-1 overflow-hidden md:grid-cols-2 rounded-2xl border border-white/8 bg-ink-850 shadow-2xl">
        <div className="flex flex-col justify-between bg-gradient-to-br from-ink-800 to-ink-950 p-10">
          <div>
            <div className="flex items-center gap-3">
              <Logo size={40} />
              <span className="text-xl font-bold text-white">{t.app.name}</span>
            </div>
            <p className="mt-6 text-2xl leading-snug font-bold text-white">{t.app.tagline}</p>
            <ul className="mt-8 space-y-3">
              {t.login.features.map((f) => (
                <li key={f} className="flex gap-3 text-sm text-slate-300">
                  <Check size={16} className="mt-1 shrink-0 text-brand" />
                  {f}
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-10 text-xs text-slate-500">{t.app.mockBadge}</p>
        </div>

        <form
          className="p-10"
          onSubmit={(e) => {
            e.preventDefault();
            a.login(email.trim() || t.login.demoEmail, plan);
          }}
        >
          <h1 className="text-xl font-bold text-white">{t.login.title}</h1>
          <p className="mt-1 text-xs text-slate-400">{t.login.subtitle}</p>

          <label className="mt-6 block text-[13px] font-medium text-slate-300" htmlFor="email">
            {t.login.email}
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t.login.emailPlaceholder}
            className={cx(inputClass, 'mt-1.5')}
          />
          <label className="mt-4 block text-[13px] font-medium text-slate-300" htmlFor="password">
            {t.login.password}
          </label>
          <input id="password" type="password" autoComplete="off" className={cx(inputClass, 'mt-1.5')} />
          <p className="mt-1 text-[11px] text-slate-500">{t.login.passwordHint}</p>

          <fieldset className="mt-5">
            <legend className="text-[13px] font-medium text-slate-300">{t.login.choosePlan}</legend>
            <div className="mt-2 space-y-2">
              {PLANS.map((p) => (
                <label
                  key={p}
                  className={cx(
                    'flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5',
                    plan === p ? 'border-brand bg-brand/8' : 'border-white/10 hover:bg-white/5',
                  )}
                >
                  <input
                    type="radio"
                    name="plan"
                    checked={plan === p}
                    onChange={() => setPlan(p)}
                    className="accent-[#FFD400]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-white">{t.plans[p].name}</span>
                    <span className="block text-xs text-slate-400">{t.plans[p].desc}</span>
                  </span>
                  <span className="text-xs whitespace-nowrap text-slate-400">{t.plans[p].price}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <Button type="submit" variant="primary" className="mt-6 w-full">
            {t.login.submit}
          </Button>
        </form>
      </div>
    </div>
  );
}
