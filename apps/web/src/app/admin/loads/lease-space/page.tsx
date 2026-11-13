import { type LeaseCalendarDay, type LeaseCalendarDto, leaseUsePercent } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { formatDay } from '@/lib/dates';

export const metadata: Metadata = { title: 'Lease space' };

const DAY_MS = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** Green with room, amber when nearly full, red when over. */
function cellClass(day: LeaseCalendarDay, percent: number | null) {
  if (day.outside) return 'bg-slate-50 text-slate-300';
  if (!day.bookedGrams) return 'text-slate-400';
  if (percent == null) return 'bg-slate-100 text-slate-800';
  if (percent > 100) return 'bg-red-50 text-red-700 font-semibold';
  if (percent >= 80) return 'bg-amber-50 text-amber-800';
  return 'bg-green-50 text-green-700';
}

export default async function LeaseSpacePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const { from } = await searchParams;
  const query = new URLSearchParams({ days: '14' });
  if (from && DATE.test(from)) query.set('from', from);
  const cal = await adminFetch<LeaseCalendarDto>(`/leases/calendar?${query}`);
  const nav = (label: string, date: string) => (
    <Link
      href={`/admin/loads/lease-space?from=${date}`}
      className="rounded-full bg-white px-3 py-1 text-sm font-medium text-slate-700 shadow-soft hover:text-ink"
    >
      {label}
    </Link>
  );

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Lease space"
        description="Weight booked on each train lease by day, against its capacity. Loads count on their departure date once they are put on a lease."
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {nav('← Earlier', shift(cal.from, -14))}
        {nav('Today', new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }))}
        {nav('Later →', shift(cal.from, 14))}
        <span className="ml-auto flex flex-wrap gap-3 text-xs text-slate-500">
          <span className="rounded bg-green-50 px-2 py-0.5 text-green-700">Room left</span>
          <span className="rounded bg-amber-50 px-2 py-0.5 text-amber-800">80% or more</span>
          <span className="rounded bg-red-50 px-2 py-0.5 text-red-700">Over capacity</span>
          <span className="rounded bg-slate-50 px-2 py-0.5 text-slate-400">
            Outside lease dates
          </span>
        </span>
      </div>
      {cal.rows.length === 0 ? (
        <EmptyState title="No leases in these dates">
          Add leases on a leaseholder (Masters → Leaseholders), then pick the lease on a load.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-soft">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                <th className="sticky left-0 z-10 bg-white px-4 py-3 font-medium">Lease</th>
                {cal.days.map((d) => (
                  <th key={d} className="px-2 py-3 text-center font-medium whitespace-nowrap">
                    {formatDay(d)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cal.rows.map(({ lease, leaseholder, days }) => (
                <tr key={lease.id} className="border-b border-slate-50 last:border-0">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-white px-4 py-3 text-left font-normal whitespace-nowrap"
                  >
                    <Link
                      href={`/admin/leaseholders/${leaseholder.id}`}
                      className="font-medium text-slate-900 hover:text-ink"
                    >
                      {lease.trainNumber}
                      {lease.compartment ? ` · ${lease.compartment}` : ''}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {leaseholder.name}
                      {lease.capacityKg ? ` · ${lease.capacityKg} kg` : ' · capacity not set'}
                    </div>
                  </th>
                  {days.map((day) => {
                    const percent = leaseUsePercent(day.bookedGrams, lease.capacityKg);
                    return (
                      <td
                        key={day.date}
                        title={
                          day.outside
                            ? 'Outside the lease dates'
                            : `${formatKg(day.bookedGrams)} on ${day.loads} load${day.loads === 1 ? '' : 's'}${percent != null ? ` (${percent}% of capacity)` : ''}`
                        }
                        className={`px-2 py-3 text-center tabular-nums whitespace-nowrap ${cellClass(day, percent)}`}
                      >
                        {day.outside
                          ? '·'
                          : day.bookedGrams
                            ? percent != null
                              ? `${percent}%`
                              : formatKg(day.bookedGrams)
                            : '—'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
