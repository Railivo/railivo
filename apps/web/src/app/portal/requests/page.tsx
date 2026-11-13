import { type PortalRequestDto, REQUIREMENT_STATUS_LABELS } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, EmptyState, LinkButton, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { formatDateTime, formatDay } from '@/lib/dates';

export const metadata: Metadata = { title: 'Requests' };

const TONE = { NEW: 'amber', ASSIGNED: 'blue', BOOKED: 'green', DECLINED: 'slate' } as const;

export default async function PortalRequests({
  searchParams,
}: {
  searchParams: Promise<{ made?: string }>;
}) {
  const { made } = await searchParams;
  const rows = await adminFetch<PortalRequestDto[]>('/portal/requests');
  const just = made && rows.find((r) => r.number === made);
  return (
    <div>
      <PageHeader
        title="Requests"
        description="Bookings you asked for. The office confirms each one, then it becomes a bilty."
        actions={<LinkButton href="/portal/book">Book a parcel</LinkButton>}
      />
      {just ? (
        <p role="status" className="mb-4 rounded-2xl bg-green-50 px-4 py-3 text-sm text-green-800">
          Request {just.number} sent. The office will confirm the price and pickup with you.
        </p>
      ) : null}
      {rows.length ? (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} className="rounded-2xl bg-white p-4 shadow-soft">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-sm font-semibold text-ink">{r.number}</p>
                  <p className="text-sm text-slate-700">
                    {r.route}
                    {r.wantedBy ? ` · by ${formatDay(r.wantedBy)}` : ''}
                  </p>
                  <p className="text-xs text-slate-500">
                    {[
                      r.packages ? `${r.packages} pkgs` : null,
                      r.weightGrams ? formatKg(r.weightGrams) : null,
                      r.goods,
                    ]
                      .filter(Boolean)
                      .join(' · ')}{' '}
                    · asked {formatDateTime(r.createdAt)}
                  </p>
                </div>
                <Badge tone={TONE[r.status]}>{REQUIREMENT_STATUS_LABELS[r.status]}</Badge>
              </div>
              <p className="mt-2 text-sm text-slate-600">{r.message}</p>
              <Link
                href={`/portal/book?again=${r.id}`}
                className="mt-1 mr-4 inline-block text-sm font-semibold text-brand-700"
                title="Opens a new booking with this route, goods and receiver filled in"
              >
                Book again
              </Link>
              {r.biltyId ? (
                <Link
                  href={`/portal/shipments/${r.biltyId}`}
                  className="mt-1 inline-block text-sm font-semibold text-brand-700"
                >
                  Bilty {r.biltyNumber} →
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No requests yet">
          <Link href="/portal/book" className="font-medium text-brand-700">
            Book a parcel
          </Link>{' '}
          and it shows here until the office books it.
        </EmptyState>
      )}
    </div>
  );
}
