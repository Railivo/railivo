import {
  DELIVERY_TYPE_LABELS,
  type DeliveryListItem,
  formatInr,
  PAYMENT_TYPE_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { StatusBadge } from '@/app/admin/bilties/status-badge';
import { EmptyState, PageHeader, SearchForm, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDateTime, formatDay } from '@/lib/dates';
import { count } from '@/lib/text';

export const metadata: Metadata = { title: 'Deliveries' };

const VIEWS = [
  {
    key: 'waiting',
    label: 'Received, not ready',
    empty: 'Nothing waiting at destination stations',
  },
  { key: 'ready', label: 'Ready / out for delivery', empty: 'Nothing ready or out for delivery' },
  { key: 'due', label: 'To Pay due', empty: 'No To Pay outstanding' },
  {
    key: 'delivered',
    label: 'Delivered (30 days)',
    empty: 'Nothing delivered in the last 30 days',
  },
] as const;

export default async function DeliveriesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; q?: string }>;
}) {
  const { view: v, q } = await searchParams;
  const view = VIEWS.find((x) => x.key === v) ?? VIEWS[0];
  const query = new URLSearchParams({ view: view.key, ...(q ? { search: q } : {}) });
  const rows = await adminFetch<DeliveryListItem[]>(`/deliveries?${query}`);
  const totalDue = rows.reduce((sum, r) => sum + r.outstandingPaise, 0);

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Deliveries"
        description="Bilties at destination stations, delivery and To Pay still to collect."
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {VIEWS.map((x) => (
          <Link
            key={x.key}
            href={`/admin/deliveries?view=${x.key}`}
            aria-current={x.key === view.key ? 'page' : undefined}
            className={`rounded-full px-3 py-1 text-sm font-medium ${
              x.key === view.key
                ? 'bg-brand-600 text-white'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {x.label}
          </Link>
        ))}
      </div>
      <SearchForm defaultValue={q} placeholder="Search bilty no., consignee or mobile">
        <input type="hidden" name="view" value={view.key} />
      </SearchForm>
      {rows.length === 0 ? (
        <EmptyState title={q ? 'No bilties match' : view.empty} />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Bilty no.</Th>
              <Th>Route</Th>
              <Th>Consignee</Th>
              <Th>Delivery</Th>
              <Th>{view.key === 'delivered' ? 'Delivered' : 'At destination since'}</Th>
              <Th>Payment</Th>
              <Th className="text-right">Due</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <Td>
                  <Link
                    href={`/admin/bilties/${r.id}`}
                    className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                  >
                    {r.number}
                  </Link>
                  <span className="block text-xs text-slate-500">{formatDay(r.biltyDate)}</span>
                </Td>
                <Td className="font-mono text-xs">
                  {r.originCode} → {r.destinationCode ?? r.destinationCity}
                  {r.agentName ? (
                    <span className="block font-sans text-slate-500">{r.agentName}</span>
                  ) : null}
                </Td>
                <Td>
                  {r.consigneeName}
                  {r.consigneeMobile ? (
                    <span className="block text-xs text-slate-500">{r.consigneeMobile}</span>
                  ) : null}
                </Td>
                <Td>{DELIVERY_TYPE_LABELS[r.deliveryType]}</Td>
                <Td className="whitespace-nowrap">
                  {formatDateTime(view.key === 'delivered' ? r.deliveredAt : r.receivedAt)}
                </Td>
                <Td>{PAYMENT_TYPE_LABELS[r.paymentType]}</Td>
                <Td className="text-right tabular-nums">
                  {r.outstandingPaise ? (
                    <span className="font-semibold text-amber-800">
                      {formatInr(r.outstandingPaise)}
                    </span>
                  ) : (
                    '–'
                  )}
                </Td>
                <Td>
                  <StatusBadge status={r.status} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <p className="mt-3 text-xs text-slate-500">
        {count(rows.length, 'bilty', 'bilties')}
        {totalDue ? ` · ${formatInr(totalDue)} To Pay due` : ''}. Open a bilty to deliver it or
        record a payment.
      </p>
    </div>
  );
}
