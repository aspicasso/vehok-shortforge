import type { Shot } from '../data/sample';
import { clock, cx } from '../lib/format';

/**
 * ภาพแทนช็อต (placeholder): ไล่สีตามหมายเลขช็อต + ลายใบพัดจางๆ
 * ไม่มีสื่อของบุคคลที่สาม
 */
export function ShotArt({ shot, className, showMeta = true }: { shot: Shot; className?: string; showMeta?: boolean }) {
  const h = shot.hue;
  return (
    <div
      className={cx('relative overflow-hidden', className)}
      style={{
        background: `radial-gradient(120% 90% at ${Math.round(shot.focusX * 100)}% 40%, hsl(${h} 62% 42%) 0%, hsl(${(h + 30) % 360} 55% 20%) 55%, hsl(${(h + 60) % 360} 50% 8%) 100%)`,
      }}
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full opacity-25"
        aria-hidden="true"
      >
        <g transform={`translate(${shot.focusX * 100} 46) rotate(${shot.number * 23})`} fill="none" stroke="white" strokeWidth="0.8">
          <circle r="30" />
          <circle r="7" fill="white" fillOpacity="0.5" />
          {Array.from({ length: 12 }, (_, i) => (
            <path key={i} d="M0 -7 Q 9 -18 3 -30" transform={`rotate(${i * 30})`} />
          ))}
        </g>
      </svg>
      {showMeta && (
        <span className="absolute bottom-1 left-1 rounded bg-black/65 px-1 font-mono text-[10px] leading-4 text-white">
          #{shot.number} · {clock(shot.startMs)}
        </span>
      )}
    </div>
  );
}
