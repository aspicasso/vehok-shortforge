import { useEffect, useRef, useState } from 'react';

/** นาฬิกาเล่นพรีวิว (วนซ้ำเมื่อจบ) */
export function usePlayer(durationMs: number, resetKey: string) {
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [playing, setPlaying] = useState(!reduced);
  const [timeMs, setTimeMs] = useState(0);
  const durationRef = useRef(durationMs);
  durationRef.current = durationMs;

  useEffect(() => setTimeMs(0), [resetKey]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const delta = now - last;
      last = now;
      setTimeMs((prev) => {
        const next = prev + delta;
        return next >= durationRef.current ? 0 : next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  return {
    playing,
    timeMs: Math.min(timeMs, durationMs),
    toggle: () => setPlaying((p) => !p),
    pause: () => setPlaying(false),
    seek: (ms: number) => setTimeMs(Math.max(0, Math.min(durationRef.current, ms))),
  };
}
