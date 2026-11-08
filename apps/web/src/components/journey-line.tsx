import type { BiltyEventDto, ShipmentStatus } from '@railivo/shared';
import type { CSSProperties } from 'react';

/**
 * A bilty's route as a lit rail track (decision 0028): a station for each step, lit up to where
 * the bilty is, and a train that glides there. Times come from the bilty's own history.
 */

type Stop = { key: string; label: string; statuses: ShipmentStatus[] };

function stopsFor(deliveryType: 'STATION' | 'DOOR'): Stop[] {
  return [
    { key: 'booked', label: 'Booked', statuses: ['LR_GENERATED'] },
    { key: 'load', label: 'On a load', statuses: ['MANIFESTED'] },
    { key: 'loaded', label: 'Loaded', statuses: ['HANDED_TO_RAIL'] },
    { key: 'transit', label: 'In transit', statuses: ['IN_TRANSIT'] },
    { key: 'arrived', label: 'Arrived', statuses: ['ARRIVED_AT_DESTINATION'] },
    { key: 'received', label: 'Received', statuses: ['RECEIVED_AT_DESTINATION'] },
    {
      key: 'ready',
      label: deliveryType === 'DOOR' ? 'Out for delivery' : 'Ready to collect',
      statuses: ['READY_FOR_COLLECTION', 'OUT_FOR_DELIVERY'],
    },
    { key: 'delivered', label: 'Delivered', statuses: ['DELIVERED'] },
  ];
}

function when(iso: string) {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function JourneyLine({
  status,
  deliveryType,
  events,
  from,
  to,
}: {
  status: ShipmentStatus;
  deliveryType: 'STATION' | 'DOOR';
  events: BiltyEventDto[];
  from: string;
  to: string;
}) {
  const stops = stopsFor(deliveryType);
  const at = stops.findIndex((s) => s.statuses.includes(status));
  // Cancelled, held or returned bilties say so elsewhere on the page; the track would mislead.
  if (at < 0) return null;
  const p = at / (stops.length - 1);
  const done = status === 'DELIVERED';
  const reachedAt = (s: Stop) =>
    events.find((e) => !e.label && s.statuses.includes(e.toStatus))?.createdAt ?? null;

  return (
    <section
      aria-label={`Journey: ${stops[at]?.label}, step ${at + 1} of ${stops.length}`}
      className="rise rounded-3xl border border-white/80 bg-white px-5 pt-4 pb-5 shadow-soft"
    >
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold text-ink">{from}</span>
        <span className="text-xs font-semibold uppercase tracking-wide text-brand-700">
          {stops[at]?.label}
        </span>
        <span className="font-semibold text-ink">{to}</span>
      </div>

      {/* The track, leaning back a little. */}
      <div className="journey-track relative mx-3 mt-5 h-7" aria-hidden="true">
        <div className="journey-sleepers absolute inset-x-0 top-1/2 h-4 -translate-y-1/2 rounded-sm opacity-70" />
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-slate-200" />
        <div
          className="journey-fill absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-gradient-to-r from-brand-400 to-brand-600 shadow-[0_0_12px_rgb(242_95_28/0.55)]"
          style={{ '--p': p } as CSSProperties}
        />
        {stops.map((s, i) => (
          <span
            key={s.key}
            className={`journey-stop absolute top-1/2 grid size-4 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 ${
              i <= at ? 'border-brand-600 bg-white' : 'border-slate-300 bg-white'
            } ${i === at && !done ? 'journey-now' : ''}`}
            style={{ left: `${(i / (stops.length - 1)) * 100}%`, '--i': i } as CSSProperties}
          >
            {i <= at ? <span className="size-1.5 rounded-full bg-brand-600" /> : null}
          </span>
        ))}
        {/* The train, riding a full-width layer moved by its share of the route. */}
        <div
          className="journey-train-path pointer-events-none absolute inset-0"
          style={{ '--p': p } as CSSProperties}
        >
          <span className="absolute -top-5 left-0 -translate-x-1/2 drop-shadow-[0_6px_6px_rgb(0_0_0/0.25)]">
            <svg width="30" height="20" viewBox="0 0 30 20" role="presentation">
              <rect x="2" y="2" width="26" height="12" rx="4" fill="var(--color-ink)" />
              <rect x="6" y="5" width="6" height="4" rx="1" fill="var(--color-brand-400)" />
              <rect x="14" y="5" width="6" height="4" rx="1" fill="var(--color-brand-400)" />
              <circle cx="9" cy="16" r="2.5" fill="var(--color-ink)" />
              <circle cx="21" cy="16" r="2.5" fill="var(--color-ink)" />
            </svg>
          </span>
        </div>
      </div>

      {/* Names and times under the stations; on phones only the current one. */}
      <ol className="mt-3 grid grid-cols-8 gap-1 text-center">
        {stops.map((s, i) => {
          const t = i <= at ? reachedAt(s) : null;
          return (
            <li
              key={s.key}
              className={`${i === at ? 'block' : 'hidden sm:block'} ${i === at ? 'col-span-8 sm:col-span-1' : ''}`}
            >
              <span
                className={`block text-[11px] leading-tight ${i <= at ? 'font-semibold text-ink' : 'text-slate-400'}`}
              >
                {s.label}
              </span>
              {t ? <span className="block text-[10.5px] text-slate-500">{when(t)}</span> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
