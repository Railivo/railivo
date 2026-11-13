import {
  formatInr,
  PAYMENT_TYPE_LABELS,
  type PortalBiltyDto,
  SHIPMENT_STATUS_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Card, LinkButton, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { ApiError } from '@/lib/api';
import { formatDateTime, formatDay } from '@/lib/dates';

export const metadata: Metadata = { title: 'Shipment' };

export default async function PortalShipment({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await adminFetch<PortalBiltyDto>(`/portal/bilties/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const facts: [string, string | null][] = [
    ['From', b.consignorName],
    ['To', b.consigneeName],
    ['Booked', formatDay(b.biltyDate)],
    [
      'Goods',
      [`${b.packages} packages`, formatKg(b.chargeableWeightGrams), b.contents]
        .filter(Boolean)
        .join(' · '),
    ],
    ['Train', b.trainNumber],
    ['Payment', `${PAYMENT_TYPE_LABELS[b.paymentType]} · ${formatInr(b.grandTotalPaise)}`],
    ['You owe', b.duePaise ? formatInr(b.duePaise) : null],
  ];
  return (
    <div className="space-y-6">
      <PageHeader
        title={b.number}
        description={b.route}
        back={{ href: '/portal/shipments', label: 'Shipments' }}
        actions={
          b.direction === 'SENT' ? (
            <LinkButton
              href={`/portal/book?bilty=${b.id}`}
              hint="Opens a new booking with this route, goods and receiver filled in"
            >
              Book again
            </LinkButton>
          ) : null
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card className="p-5">
          <h2 className="mb-4 font-semibold text-ink">Journey</h2>
          <ol className="relative space-y-4 border-l-2 border-brand-200 pl-5">
            {b.timeline.map((t, i) => (
              <li key={`${t.status}-${t.at}`} className="relative">
                <span
                  className={`absolute top-1 -left-[27px] size-3 rounded-full ${
                    i === b.timeline.length - 1
                      ? 'bg-brand-600 ring-4 ring-brand-100'
                      : 'bg-brand-300'
                  }`}
                />
                <p className="text-sm font-semibold text-ink">{SHIPMENT_STATUS_LABELS[t.status]}</p>
                <p className="text-xs text-slate-500">{formatDateTime(t.at)}</p>
              </li>
            ))}
          </ol>
        </Card>
        <Card className="p-5">
          <dl className="space-y-3 text-sm">
            {facts
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">{k}</dt>
                  <dd className="font-medium text-ink">{v}</dd>
                </div>
              ))}
          </dl>
        </Card>
      </div>
    </div>
  );
}
