import type { HubDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { userCan } from '@/lib/session';

export const metadata: Metadata = { title: 'Loading hubs' };

export default async function HubsPage() {
  const [hubs, canEdit] = await Promise.all([
    adminFetch<HubDto[]>('/hubs'),
    userCan('masters', 'EDIT'),
  ]);

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Loading hubs"
        description="Places like Ahmedabad where a loading agent loads bilties sent from other stations onto trains from nearby stations."
        actions={canEdit ? <LinkButton href="/admin/hubs/new">Add hub</LinkButton> : null}
      />
      {hubs.length === 0 ? (
        <EmptyState title="No loading hubs yet">
          Add one to send bilties there by road and follow them until they are on a train.
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Hub</Th>
              <Th>Stations</Th>
              <Th>Loading agents</Th>
              <Th className="text-right">On the way</Th>
              <Th className="text-right">At the hub</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {hubs.map((h) => (
              <tr key={h.id}>
                <Td>
                  <p className="font-medium text-slate-900">{h.name}</p>
                  <p className="text-xs text-slate-500">Branch {h.branch.code}</p>
                </Td>
                <Td className="font-mono text-xs">{h.stations.map((s) => s.code).join(', ')}</Td>
                <Td>
                  {h.agents.length ? (
                    h.agents.map((a) => a.name).join(', ')
                  ) : (
                    <Badge tone="amber">None</Badge>
                  )}
                </Td>
                <Td className="text-right tabular-nums">
                  <Link href={`/admin/dispatches?hubId=${h.id}`} className="hover:underline">
                    {h.onTheWay}
                  </Link>
                </Td>
                <Td className="text-right tabular-nums">{h.atHub}</Td>
                <Td>{h.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}</Td>
                <Td className="text-right">
                  {canEdit ? (
                    <Link
                      href={`/admin/hubs/${h.id}`}
                      className="font-medium text-brand-700 hover:underline"
                    >
                      Edit
                    </Link>
                  ) : null}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
