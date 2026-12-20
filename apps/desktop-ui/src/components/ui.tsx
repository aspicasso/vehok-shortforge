import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { t } from '../i18n';
import { cx } from '../lib/format';

type ButtonVariant = 'primary' | 'secondary' | 'ghost';

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-40',
        size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm',
        variant === 'primary' && 'bg-brand text-black hover:bg-[#ffe04d] disabled:hover:bg-brand',
        variant === 'secondary' && 'border border-white/10 bg-ink-800 text-slate-100 hover:bg-ink-700',
        variant === 'ghost' && 'text-slate-300 hover:bg-white/5 hover:text-white',
        className,
      )}
    />
  );
}

export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cx('rounded-xl border border-white/8 bg-ink-850', className)}>{children}</section>;
}

export function SectionLabel({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <h3 className="text-[13px] font-semibold text-slate-200">{children}</h3>
      {hint && <span className="text-xs text-slate-500">{hint}</span>}
    </div>
  );
}

type BadgeTone = 'neutral' | 'brand' | 'green' | 'blue' | 'red';
export function Badge({ tone = 'neutral', children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
        tone === 'neutral' && 'bg-white/8 text-slate-300',
        tone === 'brand' && 'bg-brand/15 text-brand',
        tone === 'green' && 'bg-emerald-400/15 text-emerald-300',
        tone === 'blue' && 'bg-sky-400/15 text-sky-300',
        tone === 'red' && 'bg-red-400/15 text-red-300',
        className,
      )}
    >
      {children}
    </span>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div
      className={cx('h-1.5 overflow-hidden rounded-full bg-white/8', className)}
      role="progressbar"
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cx('h-full rounded-full transition-[width] duration-150', value >= 100 ? 'bg-emerald-400' : 'bg-brand')}
        style={{ width: `${Math.min(100, value)}%` }}
      />
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx('relative h-6 w-11 shrink-0 rounded-full transition-colors', checked ? 'bg-brand' : 'bg-ink-600')}
    >
      <span
        className={cx(
          'absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform',
          checked && 'translate-x-5 bg-black',
        )}
      />
    </button>
  );
}

export function Modal({
  title,
  hint,
  onClose,
  children,
  wide,
}: {
  title: string;
  hint?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={cx(
          'fade-up flex max-h-full w-full flex-col rounded-2xl border border-white/10 bg-ink-850 shadow-2xl',
          wide ? 'max-w-5xl' : 'max-w-2xl',
        )}
      >
        <header className="flex items-start justify-between gap-4 border-b border-white/8 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">{title}</h2>
            {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label={t.common.close}>
            <X size={16} />
          </Button>
        </header>
        <div className="min-h-0 flex-1 overflow-auto p-5">{children}</div>
      </div>
    </div>
  );
}

/** หัวของแต่ละหน้าจอ */
export function PageHeader({ step, title, subtitle, right }: { step?: number; title: string; subtitle: string; right?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div>
        {step && <div className="mb-1 text-xs font-semibold tracking-wide text-brand">{t.common.step(step)}</div>}
        <h1 className="text-2xl font-bold text-white">{title}</h1>
        <p className="mt-1 text-sm text-slate-400">{subtitle}</p>
      </div>
      {right}
    </div>
  );
}

/** แถบล่างของขั้นตอน: ย้อนกลับ / ถัดไป */
export function StepFooter({
  onBack,
  onNext,
  nextLabel,
  nextDisabled,
  note,
}: {
  onBack?: () => void;
  onNext?: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
  note?: ReactNode;
}) {
  return (
    <footer className="flex h-16 shrink-0 items-center justify-between gap-4 border-t border-white/8 bg-ink-900 px-5 xl:px-8">
      <div>
        {onBack && (
          <Button variant="ghost" onClick={onBack}>
            <ChevronLeft size={16} />
            {t.common.back}
          </Button>
        )}
      </div>
      <div className="flex items-center gap-4">
        {note && <span className="text-xs text-slate-400">{note}</span>}
        {onNext && (
          <Button variant="primary" onClick={onNext} disabled={nextDisabled}>
            {nextLabel ?? t.common.next}
            <ChevronRight size={16} />
          </Button>
        )}
      </div>
    </footer>
  );
}

/** โครงของหน้าจอ: เนื้อหาเลื่อนได้ + แถบล่างคงที่ */
export function Page({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto px-5 py-7 xl:px-8">{children}</div>
      {footer}
    </div>
  );
}
