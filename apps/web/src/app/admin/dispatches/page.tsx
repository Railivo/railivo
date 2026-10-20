import {
  DISPATCH_STATUS_LABELS,
  DISPATCH_STATUSES,
  type DispatchListItem,
  type HubDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { formatDay } from '@/lib/dates';
import { userCan } from '@/lib/session';
import { DispatchStatusBadge } from './status-badge';

export const metadata: Metadata = { title: 'Hub dispatches' };

export default async function DispatchesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; hubId?: string }>;
}) {
  const { status, hubId } = await searchParams;
  const query = new URLSearchParams();
  if (status) query.set('status', status);
  if (hubId) query.set('hubId', hubId);
  const [dispatches, hubs, canEdit] = await Promise.all([
    adminFetch<DispatchListItem[]>(`/hub-dispatches?${query.toString()}`),
    adminFetch<HubDto[]>('/hubs'),
    userCan('loads', 'EDIT'),
  ]);
  const hub = hubs.find((h) => h.id === hubId);

  const filter = (value: string | undefined, label: string) => {
    const q = new URLSearchParams();
    if (value) q.set('status', value);
    if (hubId) q.set('hubId', hubId);
    return (
      <Link
        key={label}
        href={`/admin/dispatches${q.size ? `?${q.toString()}` : ''}`}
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
  };

  return (
    <div className="max-w-6xl">
      <PageHeader
        title={hub ? `Hub dispatches · ${hub.name}` : 'Hub dispatches'}
        description="Bilties sent by road to a loading hub, until they are on a train."
        actions={
          canEdit && hubs.length ? (
            <LinkButton href="/admin/dispatches/new">Send to a hub</LinkButton>
          ) : null
        }
      />
      {hubs.length ? (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {hubs
            .filter((h) => h.isActive)
            .map((h) => (
              <Link
                key={h.id}
                href={h.id === hubId ? '/admin/dispatches' : `/admin/dispatches?hubId=${h.id}`}
                className={`rounded-2xl bg-white p-4 shadow-soft transition hover:shadow-float ${
                  h.id === hubId ? 'ring-2 ring-ink' : ''
                }`}
              >
                <p className="font-semibold text-ink">{h.name}</p>
                <p className="font-mono text-xs text-slate-500">
                  {h.stations.map((s) => s.code).join(' · ')}
                </p>
                <p className="mt-2 flex gap-4 text-sm">
                  <span>
                    <span className="font-semibold tabular-nums text-amber-800">{h.onTheWay}</span>{' '}
                    on the way
                  </span>
                  <span>
                    <span className="font-semibold tabular-nums text-brand-700">{h.atHub}</span> at
                    the hub
                  </span>
                </p>
              </Link>
            ))}
        </div>
      ) : null}
      <div className="mb-4 flex flex-wrap gap-2">
        {filter(undefined, 'All')}
        {DISPATCH_STATUSES.map((s) => filter(s, DISPATCH_STATUS_LABELS[s]))}
      </div>
      {hubs.length === 0 ? (
        <EmptyState title="No loading hubs yet">
          Add a hub under Masters → Loading hubs first, e.g. Ahmedabad with ADI and SBT.
        </EmptyState>
      ) : dispatches.length === 0 ? (
        <EmptyState
          title={status ? 'No dispatches with this status' : 'Nothing sent to a hub yet'}
        />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Dispatch no.</Th>
              <Th>Hub</Th>
              <Th>Sent</Th>
              <Th>Vehicle</Th>
              <Th className="text-right">Bilties</Th>
              <Th className="text-right">Received / loaded</Th>
              <Th className="text-right">Pkgs / weight</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {dispatches.map((d) => (
              <tr key={d.id} className="hover:bg-slate-50">
                <Td>
                  <Link
                    href={`/admin/dispatches/${d.id}`}
                    className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                  >
                    {d.number}
                  </Link>
                </Td>
                <Td>
                  {d.hubName}
                  {d.agentName ? (
                    <span className="block text-xs text-slate-500">{d.agentName}</span>
                  ) : null}
                </Td>
                <Td>{formatDay(d.sentOn)}</Td>
                <Td className="font-mono text-xs">{d.vehicleNumber ?? '–'}</Td>
                <Td className="text-right tabular-nums">{d.bilties}</Td>
                <Td className="text-right tabular-nums">
                  {d.received} / {d.loaded}
                </Td>
                <Td className="text-right tabular-nums">
                  {d.packages}
                  <span className="block text-xs text-slate-500">
                    {formatKg(d.chargeableWeightGrams)}
                  </span>
                </Td>
                <Td>
                  <DispatchStatusBadge status={d.status} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
