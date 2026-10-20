/**
 * A smooth area chart in plain SVG (no chart library). The line draws itself in on load;
 * each point has a hover readout.
 */
export function AreaChart({
  points,
  height = 180,
  label,
  formatValue,
}: {
  points: { x: string; y: number; tip: string }[];
  height?: number;
  label: string;
  formatValue: (n: number) => string;
}) {
  const width = 640;
  const pad = { top: 16, right: 8, bottom: 22, left: 8 };
  const max = Math.max(1, ...points.map((p) => p.y));
  const step = (width - pad.left - pad.right) / Math.max(1, points.length - 1);
  const xy = points.map((p, i) => ({
    ...p,
    cx: pad.left + i * step,
    cy: pad.top + (1 - p.y / max) * (height - pad.top - pad.bottom),
  }));
  // Catmull-Rom style smoothing through the points.
  const line = xy
    .map((p, i) => {
      if (i === 0) return `M${p.cx},${p.cy}`;
      const prev = xy[i - 1] ?? p;
      const before = xy[i - 2] ?? prev;
      const next = xy[i + 1] ?? p;
      const c1x = prev.cx + (p.cx - before.cx) / 6;
      const c1y = prev.cy + (p.cy - before.cy) / 6;
      const c2x = p.cx - (next.cx - prev.cx) / 6;
      const c2y = p.cy - (next.cy - prev.cy) / 6;
      return `C${c1x},${c1y} ${c2x},${c2y} ${p.cx},${p.cy}`;
    })
    .join(' ');
  const baseline = height - pad.bottom;
  const area = `${line} L${xy.at(-1)?.cx ?? 0},${baseline} L${xy[0]?.cx ?? 0},${baseline} Z`;
  const ticks = xy.filter((_, i) => i % 7 === 0 || i === xy.length - 1);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={label}>
      <defs>
        <linearGradient id="area-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--color-brand-500)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--color-brand-500)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <line
        x1={pad.left}
        x2={width - pad.right}
        y1={pad.top}
        y2={pad.top}
        stroke="var(--color-slate-200)"
        strokeDasharray="4 6"
      />
      <text
        x={width - pad.right}
        y={pad.top - 4}
        textAnchor="end"
        className="fill-slate-400 text-[10px]"
      >
        {formatValue(max)}
      </text>
      <path d={area} fill="url(#area-fill)" className="animate-fade" />
      <path
        d={line}
        fill="none"
        stroke="var(--color-brand-600)"
        strokeWidth="2.5"
        strokeLinecap="round"
        pathLength={1}
        style={{
          strokeDasharray: 1,
          strokeDashoffset: 1,
          animation: 'draw 1.1s cubic-bezier(0.65,0,0.35,1) 0.2s forwards',
        }}
      />
      {xy.map((p) => (
        <g key={p.x} className="group">
          <rect x={p.cx - step / 2} y={0} width={step} height={baseline} fill="transparent" />
          <circle
            cx={p.cx}
            cy={p.cy}
            r="4"
            className="fill-white stroke-brand-600 opacity-0 transition group-hover:opacity-100"
            strokeWidth="2"
          />
          <title>{p.tip}</title>
        </g>
      ))}
      {ticks.map((p) => (
        <text
          key={p.x}
          x={p.cx}
          y={height - 6}
          textAnchor="middle"
          className="fill-slate-400 text-[10px]"
        >
          {new Date(`${p.x}T00:00:00`).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
          })}
        </text>
      ))}
    </svg>
  );
}

/** ₹ in lakh / crore for headline figures: 1250000 paise → "₹12.5K", 2.5 crore → "₹2.5Cr". */
export function compactInr(paise: number): string {
  const rupees = paise / 100;
  const fmt = (n: number, unit: string) =>
    `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 1 })}${unit}`;
  if (rupees >= 1_00_00_000) return fmt(rupees / 1_00_00_000, 'Cr');
  if (rupees >= 1_00_000) return fmt(rupees / 1_00_000, 'L');
  if (rupees >= 1_000) return fmt(rupees / 1_000, 'K');
  return `₹${Math.round(rupees).toLocaleString('en-IN')}`;
}
