import { LOAD_STATUS_LABELS, LOAD_STATUSES, type LoadListItem } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { formatDay } from '@/lib/dates';
import { userCan } from '@/lib/session';
import { LoadStatusBadge } from './status-badge';

export const metadata: Metadata = { title: 'Loads' };

export default async function LoadsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const canEdit = await userCan('loads', 'EDIT');
  const { status } = await searchParams;
  const loads = await adminFetch<LoadListItem[]>(
    `/loads${status ? `?status=${encodeURIComponent(status)}` : ''}`,
  );

  const filter = (value: string | undefined, label: string) => (
    <Link
      key={label}
      href={value ? `/admin/loads?status=${value}` : '/admin/loads'}
      aria-current={status === value ? 'page' : undefined}
      className={`rounded-full px-3 py-1 text-sm font-medium ${
        status === value
          ? 'bg-brand-600 text-white'
          : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
      }`}
    >
      {label}
    </Link>
  );

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Loads"
        description="Bilties grouped onto a train: loading, transit and arrival."
        actions={canEdit ? <LinkButton href="/admin/loads/new">New load</LinkButton> : null}
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {filter(undefined, 'All')}
        {LOAD_STATUSES.map((s) => filter(s, LOAD_STATUS_LABELS[s]))}
      </div>
      {loads.length === 0 ? (
        <EmptyState title={status ? 'No loads with this status' : 'No loads yet'}>
          {status ? null : (
            <Link href="/admin/loads/new" className="font-medium text-brand-700">
              Create the first load
            </Link>
          )}
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Load no.</Th>
              <Th>Route</Th>
              <Th>Train</Th>
              <Th>Departure</Th>
              <Th className="text-right">Bilties</Th>
              <Th className="text-right">Pkgs / weight</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {loads.map((l) => (
              <tr key={l.id} className="hover:bg-slate-50">
                <Td>
                  <Link
                    href={`/admin/loads/${l.id}`}
                    className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                  >
                    {l.number}
                  </Link>
                </Td>
                <Td className="font-mono text-xs">
                  {l.originCode} → {l.destinationCode ?? 'several'}
                </Td>
                <Td>{l.trainNumber ?? <span className="text-amber-700">Not entered</span>}</Td>
                <Td>{formatDay(l.departureDate)}</Td>
                <Td className="text-right tabular-nums">{l.bilties}</Td>
                <Td className="text-right tabular-nums">
                  {l.packages}
                  <span className="block text-xs text-slate-500">
                    {formatKg(l.chargeableWeightGrams)}
                  </span>
                </Td>
                <Td>
                  <LoadStatusBadge status={l.status} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
