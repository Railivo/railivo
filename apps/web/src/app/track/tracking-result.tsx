'use client';

import { formatInr, type PublicTracking, trackingJourney } from '@railivo/shared';
import {
  CalendarDays,
  CircleAlert,
  Clock,
  IndianRupee,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  TrainFront,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui';
import { Complaints } from './complaints';

function day(iso: string) {
  return new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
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

function Tile({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-white/15 px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-xs font-medium text-white/80">
        {icon}
        {label}
      </p>
      <p className="mt-0.5 font-semibold text-white">{children}</p>
    </div>
  );
}

/** A tracked bilty: route, key facts, the journey so far and what is next (decision 0062). */
export function TrackingResult({
  r,
  lookup,
}: {
  r: PublicTracking;
  /** What was typed to find it, to check a complaint the same way. */
  lookup: { number: string; mobile: string };
}) {
  const journey = trackingJourney(r);
  const current = journey.steps.findIndex((s) => s.state === 'current');
  const progress = current < 0 ? 100 : Math.round((current / (journey.steps.length - 1)) * 100);
  const payment =
    r.payment.type === 'TO_PAY'
      ? r.payment.toPayPaise
        ? `To pay on delivery: ${formatInr(r.payment.toPayPaise)}`
        : 'To Pay, paid'
      : r.payment.type === 'PAID'
        ? 'Paid at booking'
        : 'Billed to account';

  function share() {
    const link = `${window.location.origin}/track?number=${encodeURIComponent(r.number)}`;
    const text = `Track bilty ${r.number} (${r.from} to ${r.to}) with ${r.company.name}: ${link}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }

  return (
    <div className="space-y-4" aria-live="polite">
      <div className="animate-fade overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white shadow-soft">
        <p className="text-xs font-semibold uppercase tracking-widest text-white/70">Bilty</p>
        <p className="font-mono text-xl font-bold">{r.number}</p>
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-sm font-semibold text-brand-700">
          {journey.attention ? <CircleAlert className="size-4" aria-hidden /> : null}
          {journey.attention?.label ?? journey.steps[Math.max(current, 0)]?.label ?? 'Delivered'}
          {current < 0 && !journey.attention ? ' ✓' : ''}
        </p>

        <div
          className="mt-5"
          role="img"
          aria-label={`${r.from} to ${r.to}, ${progress}% of the way`}
        >
          <div className="relative mx-4 h-1 rounded-full bg-white/30">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-white"
              style={{ width: `${progress}%` }}
            />
            <span
              className="absolute top-1/2 grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-brand-700 shadow-soft"
              style={{ left: `${progress}%` }}
            >
              <TrainFront className="size-5" aria-hidden />
            </span>
          </div>
          <div className="mt-5 flex justify-between gap-4 text-sm">
            <p className="font-semibold">{r.from}</p>
            <p className="flex items-center gap-1 text-right font-semibold">
              <MapPin className="size-4" aria-hidden />
              {r.to}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <Tile icon={<CalendarDays className="size-3.5" aria-hidden />} label="Booked">
            {day(r.biltyDate)}
          </Tile>
          <Tile icon={<Clock className="size-3.5" aria-hidden />} label="Expected by">
            {r.expectedArrival ? day(r.expectedArrival) : current < 0 ? 'Arrived' : 'Not set yet'}
          </Tile>
          <Tile icon={<Package className="size-3.5" aria-hidden />} label="Packages">
            {r.packages}
          </Tile>
          <Tile icon={<TrainFront className="size-3.5" aria-hidden />} label="Train">
            {r.trainNumber ?? 'Not loaded yet'}
          </Tile>
          <div className="col-span-2">
            <Tile icon={<IndianRupee className="size-3.5" aria-hidden />} label="Payment">
              {payment}
            </Tile>
          </div>
        </div>
      </div>

      {journey.attention ? (
        <p
          role="status"
          className="flex gap-2 rounded-2xl bg-mustard-soft px-4 py-3 text-sm text-amber-900"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {journey.attention.message}
        </p>
      ) : null}

      <Card className="p-5">
        <h2 className="font-semibold text-ink">Journey</h2>
        <ol className="mt-4">
          {journey.steps.map((s, i) => (
            <li key={s.key} className="relative flex gap-3 pb-5 last:pb-0">
              {i < journey.steps.length - 1 ? (
                <span
                  aria-hidden
                  className={`absolute top-5 left-[9px] h-[calc(100%-12px)] w-0.5 ${
                    s.state === 'done' ? 'bg-brand-600' : 'bg-slate-200'
                  }`}
                />
              ) : null}
              <span
                aria-hidden
                className={`relative mt-0.5 size-5 shrink-0 rounded-full border-2 ${
                  s.state === 'next'
                    ? 'border-slate-300 bg-white'
                    : s.state === 'current'
                      ? 'border-brand-600 bg-white ring-4 ring-brand-100'
                      : 'border-brand-600 bg-brand-600'
                }`}
              />
              <div>
                <p
                  className={`font-semibold ${s.state === 'next' ? 'text-slate-400' : 'text-ink'}`}
                >
                  {s.label}
                  <span className="sr-only">
                    {s.state === 'done'
                      ? ' (done)'
                      : s.state === 'current'
                        ? ' (now)'
                        : ' (to come)'}
                  </span>
                </p>
                {s.at ? <p className="text-xs text-slate-500">{when(s.at)}</p> : null}
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <Complaints claims={r.claims} lookup={lookup} />

      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={share}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#25D366] px-4 py-2.5 text-sm font-semibold text-white shadow-soft hover:brightness-95"
          title="Sends a tracking link by WhatsApp. The link has only the bilty number; the mobile number is still needed to see it."
        >
          <MessageCircle className="size-4" aria-hidden />
          Share on WhatsApp
        </button>
        {r.company.phone ? (
          <a
            href={`tel:${r.company.phone}`}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-brand-700 shadow-soft hover:bg-brand-50"
          >
            <Phone className="size-4" aria-hidden />
            Call {r.company.name}
          </a>
        ) : null}
      </div>
    </div>
  );
}
