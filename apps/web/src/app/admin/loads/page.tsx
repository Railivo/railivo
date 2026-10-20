import { LOAD_STATUS_LABELS, LOAD_STATUSES, type LoadListItem } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { formatDay } from '@/lib/dates';
import { fyOptions, resolveFy } from '@/lib/fy';
import { userCan } from '@/lib/session';
import { LoadStatusBadge } from './status-badge';

export const metadata: Metadata = { title: 'Loads' };

export default async function LoadsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; fy?: string }>;
}) {
  const canEdit = await userCan('loads', 'EDIT');
  const { status, fy } = await searchParams;
  const year = resolveFy(fy);
  const query = new URLSearchParams();
  if (status) query.set('status', status);
  if (year) query.set('fy', year);
  const loads = await adminFetch<LoadListItem[]>(`/loads?${query}`);
  const link = (next: { status?: string; fy?: string }) => {
    const q = new URLSearchParams();
    const st = 'status' in next ? next.status : status;
    const y = 'fy' in next ? next.fy : fy;
    if (st) q.set('status', st);
    if (y) q.set('fy', y);
    return q.size ? `/admin/loads?${q}` : '/admin/loads';
  };

  const filter = (value: string | undefined, label: string) => (
    <Link
      key={label}
      href={link({ status: value })}
      aria-current={status === value ? 'page' : undefined}
      className={`rounded-full px-3 py-1 text-sm font-medium ${
        status === value
          ? 'bg-ink text-white shadow-float'
          : 'bg-white text-slate-700 shadow-soft hover:text-ink'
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
      <div
        className="mb-2 flex flex-wrap gap-2"
        title="Loads are numbered per financial year (April to March)"
      >
        {[...fyOptions(), { value: 'all', label: 'All years' }].map((o) => {
          const on = (fy === 'all' ? 'all' : year) === o.value;
          return (
            <Link
              key={o.value}
              href={link({ fy: o.value })}
              aria-current={on ? 'page' : undefined}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                on ? 'bg-brand-600 text-white' : 'bg-white/70 text-slate-600 hover:text-ink'
              }`}
            >
              {o.label}
            </Link>
          );
        })}
      </div>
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
