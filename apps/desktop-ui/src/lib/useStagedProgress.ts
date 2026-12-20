import { useEffect, useRef, useState } from 'react';

/**
 * ความคืบหน้าจำลองแบบหลายขั้น ทำทีละขั้นจนครบแล้วเรียก onDone
 * durations = เวลาของแต่ละขั้น (มิลลิวินาที)
 */
export function useStagedProgress(durations: number[], onDone: () => void) {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<number[]>(() => durations.map(() => 0));
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!running) return;
    const started = performance.now();
    const total = durations.reduce((a, b) => a + b, 0);
    const timer = setInterval(() => {
      const elapsed = performance.now() - started;
      let acc = 0;
      setProgress(
        durations.map((d) => {
          const p = Math.min(1, Math.max(0, (elapsed - acc) / d));
          acc += d;
          return Math.round(p * 100);
        }),
      );
      if (elapsed >= total) {
        clearInterval(timer);
        setRunning(false);
        onDoneRef.current();
      }
    }, 80);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  const start = () => {
    setProgress(durations.map(() => 0));
    setRunning(true);
  };
  const complete = () => setProgress(durations.map(() => 100));
  return { running, progress, start, complete };
}
