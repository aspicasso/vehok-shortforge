import type { Shot } from '../data/sample';
import { t } from '../i18n';
import { clock, cx } from '../lib/format';
import { ShotArt } from './ShotArt';
import { Badge } from './ui';

export function usageLabel(usedIn: number[] | undefined): string | null {
  if (!usedIn || usedIn.length === 0) return null;
  return usedIn.map((n) => `#${n}`).join(', ');
}

/** การ์ดช็อตในดัชนี: ภาพแทน, timecode, คำอธิบาย, ป้าย "ใช้ในชอร์ต" */
export function ShotCard({
  shot,
  usedIn,
  onClick,
  highlight,
  note,
}: {
  shot: Shot;
  usedIn?: number[];
  onClick?: () => void;
  highlight?: boolean;
  note?: string;
}) {
  const used = usageLabel(usedIn);
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={cx(
        'flex flex-col overflow-hidden rounded-xl border bg-ink-850 text-left',
        highlight ? 'border-brand ring-1 ring-brand' : 'border-white/8',
        onClick && 'transition-colors hover:border-white/30',
      )}
    >
      <div className="relative">
        <ShotArt shot={shot} className="aspect-video w-full" showMeta={false} />
        <span className="absolute top-1.5 left-1.5 rounded bg-black/70 px-1.5 font-mono text-[11px] leading-5 text-white">
          #{shot.number}
        </span>
        <span className="absolute right-1.5 bottom-1.5 rounded bg-black/70 px-1.5 font-mono text-[11px] leading-5 text-white">
          {clock(shot.startMs)}–{clock(shot.endMs)}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-2.5">
        <p className="line-clamp-2 text-xs leading-relaxed text-slate-300">{shot.description}</p>
        <div className="mt-auto flex flex-wrap gap-1">
          {note && <Badge tone="blue">{note}</Badge>}
          {used ? <Badge tone="brand">{t.indexing.usedIn(used)}</Badge> : !note && <Badge>{t.indexing.unused}</Badge>}
        </div>
      </div>
    </Tag>
  );
}
