/** ชิ้นส่วนที่หน้าจอ Studio ใช้ร่วมกัน */
import type { ReactNode } from 'react';
import { Check, CircleAlert, Loader2, Lock } from 'lucide-react';
import { Button, Panel, ProgressBar } from '../components/ui';
import { cx } from '../lib/format';

export const api = window.shortforge;

export type Guard = <T>(fn: () => Promise<T>) => Promise<T | undefined>;

export interface JobState {
  state: 'idle' | 'running' | 'done' | 'error';
  detail?: string;
  pct?: number;
  item?: string;
  message?: string;
}
export const IDLE: JobState = { state: 'idle' };

export const sec = (ms: number) => `${(ms / 1000).toFixed(1)} วิ`;
export const INPUT = 'h-10 w-full rounded-lg border border-white/10 bg-ink-900 px-3 text-sm text-white placeholder:text-slate-500 disabled:opacity-50';

export function Header({ n, title, sub, right }: { n: number; title: string; sub: string; right?: ReactNode }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <div>
        <div className="text-xs font-semibold text-brand">ขั้นที่ {n}</div>
        <h1 className="text-xl font-bold text-white">{title}</h1>
        <p className="mt-1 text-sm text-slate-400">{sub}</p>
      </div>
      {right}
    </div>
  );
}

export function JobBar({ job, label, onCancel }: { job: JobState; label: string; onCancel?: () => void }) {
  if (job.state === 'idle') return null;
  return (
    <Panel className="mb-5 px-4 py-3">
      <div className="flex items-center gap-3 text-sm">
        {job.state === 'running' && <Loader2 className="size-4 animate-spin text-brand" />}
        {job.state === 'done' && <Check className="size-4 text-emerald-300" />}
        {job.state === 'error' && <CircleAlert className="size-4 text-red-300" />}
        <div className="min-w-0 flex-1">
          <div className="font-medium text-slate-100">
            {label}
            {job.state === 'done' && ' เสร็จแล้ว'}
            {job.state === 'error' && ' ไม่สำเร็จ'}
          </div>
          {job.detail && job.state === 'running' && <div className="truncate text-xs text-slate-400">{job.detail}</div>}
        </div>
        {job.state === 'running' && onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            ยกเลิก
          </Button>
        )}
      </div>
      {job.state === 'running' && job.pct !== undefined && <ProgressBar value={job.pct} className="mt-2" />}
    </Panel>
  );
}

export function Row({ ok, label, value, action }: { ok: boolean; label: string; value: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-b border-white/6 px-4 py-2.5 last:border-0">
      {ok ? <Check className="size-4 shrink-0 text-emerald-300" /> : <CircleAlert className="size-4 shrink-0 text-slate-500" />}
      <div className="w-36 shrink-0 text-[13px] text-slate-400">{label}</div>
      <div className="min-w-0 flex-1 truncate text-[13px] text-slate-100">{value}</div>
      {action}
    </div>
  );
}

/** ป้าย "Pro" บนสิ่งที่แพ็กเกจปัจจุบันยังใช้ไม่ได้ */
export function ProTag({ className }: { className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-md bg-brand/15 px-1.5 py-0.5 text-[11px] font-semibold text-brand', className)}>
      <Lock className="size-3" /> Pro
    </span>
  );
}
