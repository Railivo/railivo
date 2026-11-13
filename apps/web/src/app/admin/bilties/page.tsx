import {
  type BiltyListItem,
  formatInr,
  PAYMENT_TYPE_LABELS,
  SHIPMENT_STATUS_LABELS,
  type ShipmentStatus,
  TRANSPORT_MODE_LABELS,
  TRANSPORT_MODES,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, LinkButton, PageHeader, SearchForm, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { fyOptions, resolveFy } from '@/lib/fy';
import { userCan } from '@/lib/session';
import { count } from '@/lib/text';
import { StatusBadge } from './status-badge';

export const metadata: Metadata = { title: 'Bilties' };

const FILTER_STATUSES: ShipmentStatus[] = [
  'LR_GENERATED',
  'MANIFESTED',
  'HANDED_TO_RAIL',
  'IN_TRANSIT',
  'ARRIVED_AT_DESTINATION',
  'RECEIVED_AT_DESTINATION',
  'CANCELLED',
];

function formatDate(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

export default async function BiltiesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; mode?: string; status?: string; fy?: string }>;
}) {
  const canEdit = await userCan('bilties', 'EDIT');
  const { q, mode, status, fy } = await searchParams;
  const year = resolveFy(fy);
  const query = new URLSearchParams();
  if (q) query.set('search', q);
  if (mode) query.set('mode', mode);
  if (status) query.set('status', status);
  if (year) query.set('fy', year);
  const bilties = await adminFetch<BiltyListItem[]>(`/bilties${query.size ? `?${query}` : ''}`);
  const filtered = Boolean(q || mode || status);

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Bilties"
        description="Lorry receipts / bilties for rail, road and air."
        actions={
          canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              <LinkButton
                href="/admin/bilties/new/quick"
                variant="secondary"
                hint="For a customer who has booked before: type their mobile or GSTIN and the bilty fills from their last one"
              >
                Quick bilty
              </LinkButton>
              <LinkButton href="/admin/bilties/new">New bilty</LinkButton>
            </div>
          ) : null
        }
      />
      <SearchForm defaultValue={q} placeholder="Search bilty no., party, mobile or train no.">
        <select
          name="fy"
          defaultValue={fy === 'all' ? 'all' : (year ?? '')}
          aria-label="Financial year"
          title="Bilties are numbered per financial year (April to March)"
          className="rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm"
        >
          {fyOptions().map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
          <option value="all">All years</option>
        </select>
        <select
          name="mode"
          defaultValue={mode ?? ''}
          aria-label="Mode"
          className="rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm"
        >
          <option value="">All modes</option>
          {TRANSPORT_MODES.map((m) => (
            <option key={m} value={m}>
              {TRANSPORT_MODE_LABELS[m]}
            </option>
          ))}
        </select>
        <select
          name="status"
          defaultValue={status ?? ''}
          aria-label="Status"
          className="rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          {FILTER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {SHIPMENT_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </SearchForm>

      {bilties.length === 0 ? (
        <EmptyState title={filtered ? 'No bilties match' : 'No bilties yet'}>
          {filtered ? null : (
            <Link href="/admin/bilties/new" className="font-medium text-brand-700">
              Create the first bilty
            </Link>
          )}
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Bilty no.</Th>
              <Th>Date</Th>
              <Th>Route</Th>
              <Th>Consignor → Consignee</Th>
              <Th className="text-right">Pkgs / weight</Th>
              <Th>Payment</Th>
              <Th className="text-right">Total</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {bilties.map((b) => (
              <tr key={b.id} className="hover:bg-slate-50">
                <Td>
                  <Link
                    href={`/admin/bilties/${b.id}`}
                    className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                  >
                    {b.number}
                  </Link>
                </Td>
                <Td className="whitespace-nowrap">{formatDate(b.biltyDate)}</Td>
                <Td className="whitespace-nowrap">
                  {b.originCode ? (
                    <span className="font-mono text-xs">
                      {b.originCode} → {b.destinationCode}
                    </span>
                  ) : (
                    `${b.originCity} → ${b.destinationCity}`
                  )}
                  <span className="block text-xs text-slate-500">
                    {TRANSPORT_MODE_LABELS[b.mode]}
                  </span>
                </Td>
                <Td>
                  {b.consignorName}
                  <span className="block text-xs text-slate-500">→ {b.consigneeName}</span>
                </Td>
                <Td className="text-right tabular-nums">
                  {b.packages}
                  <span className="block text-xs text-slate-500">
                    {formatKg(b.chargeableWeightGrams)}
                  </span>
                </Td>
                <Td>{PAYMENT_TYPE_LABELS[b.paymentType]}</Td>
                <Td className="text-right font-semibold tabular-nums">
                  {formatInr(b.grandTotalPaise)}
                </Td>
                <Td>
                  <StatusBadge status={b.status} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <p className="mt-3 text-xs text-slate-500">
        {count(bilties.length, 'bilty', 'bilties')}
        {bilties.length === 200 ? ' (latest 200; search to find older ones)' : ''}
      </p>
    </div>
  );
}
