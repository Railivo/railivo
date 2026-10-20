'use client';

import { useEffect, useRef, useState } from 'react';
import { compactInr } from './area-chart';

/** A number that counts up from zero when it first appears (instantly with reduced motion). */
export function CountUp({
  value,
  durationMs = 900,
  kind = 'number',
}: {
  value: number;
  durationMs?: number;
  /** "inr": value is paise, shown as ₹ in thousands / lakh / crore. */
  kind?: 'number' | 'inr';
}) {
  const format = (n: number) => (kind === 'inr' ? compactInr(n) : n.toLocaleString('en-IN'));
  const [shown, setShown] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) {
      setShown(value);
      return;
    }
    started.current = true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || value === 0) {
      setShown(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - (1 - t) ** 3;
      setShown(Math.round(value * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, durationMs]);

  return <span className="tabular-nums">{format(shown)}</span>;
}
