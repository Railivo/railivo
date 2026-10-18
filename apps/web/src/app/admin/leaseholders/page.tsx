import { LEASEHOLDER_SOURCE_LABELS, type LeaseholderDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';

export const metadata: Metadata = { title: 'Leaseholders' };

export default async function LeaseholdersPage() {
  const leaseholders = await adminFetch<LeaseholderDto[]>('/leaseholders');
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Leaseholders"
        description="Who holds the train leases, where you found them, and which agent connects you."
        actions={<LinkButton href="/admin/leaseholders/new">Add leaseholder</LinkButton>}
      />
      {leaseholders.length === 0 ? (
        <EmptyState title="No leaseholders yet">
          Record leaseholders from IREPS, contacts, WhatsApp groups or agents, with their train
          leases.
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Leaseholder</Th>
              <Th>Found through</Th>
              <Th>Via agent</Th>
              <Th>Current leases</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {leaseholders.map((lh) => {
              const current = lh.leases.filter((l) => !l.validTo || l.validTo >= today);
              return (
                <tr key={lh.id}>
                  <Td>
                    <p className="font-medium text-slate-900">
                      {lh.name} {lh.isActive ? null : <Badge>Inactive</Badge>}
                    </p>
                    {lh.phone ? <p className="text-xs text-slate-500">{lh.phone}</p> : null}
                  </Td>
                  <Td>{LEASEHOLDER_SOURCE_LABELS[lh.source]}</Td>
                  <Td>{lh.viaAgent?.name ?? <span className="text-slate-400">Direct</span>}</Td>
                  <Td>
                    {current.length === 0 ? (
                      <span className="text-slate-400">None</span>
                    ) : (
                      <span className="font-mono text-xs">
                        {current.map((l) => l.trainNumber).join(', ')}
                      </span>
                    )}
                  </Td>
                  <Td className="text-right">
                    <Link
                      href={`/admin/leaseholders/${lh.id}`}
                      className="font-medium text-brand-700 hover:underline"
                    >
                      Open
                    </Link>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </div>
  );
}
