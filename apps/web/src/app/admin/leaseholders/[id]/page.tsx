import { type AgentDto, formatInr, type LeaseholderDto, type PortalUserDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DocumentsSection } from '@/components/documents-section';
import { LedgerLink } from '@/components/ledger-link';
import { Badge, EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { customFieldsFor } from '@/lib/custom-fields';
import { userCan } from '@/lib/session';
import { PortalLogins } from '../../parties/[id]/portal-logins';
import { DeleteLeaseButton } from '../delete-lease-button';
import { LeaseholderForm } from '../leaseholder-form';

export const metadata: Metadata = { title: 'Leaseholder' };

function formatDate(date: string | null) {
  if (!date) return '–';
  return new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default async function LeaseholderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const fields = await customFieldsFor('LEASEHOLDER');
  const [leaseholder, agents] = await Promise.all([
    adminFetch<LeaseholderDto>(`/leaseholders/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<AgentDto[]>('/agents'),
  ]);
  const [logins, canManage] = await Promise.all([
    adminFetch<PortalUserDto[]>(`/leaseholders/${id}/logins`).catch(() => [] as PortalUserDto[]),
    userCan('users', 'EDIT'),
  ]);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-10">
      <div>
        <PageHeader
          title={leaseholder.name}
          back={{ href: '/admin/leaseholders', label: 'Leaseholders' }}
          actions={<LedgerLink leaseholderId={id} />}
        />
        <LeaseholderForm leaseholder={leaseholder} agents={agents} fields={fields} />
      </div>

      <section className="max-w-5xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">Leases</h2>
          <LinkButton href={`/admin/leaseholders/${id}/leases/new`}>Add lease</LinkButton>
        </div>
        {leaseholder.leases.length === 0 ? (
          <EmptyState title="No leases recorded">
            Add the trains this leaseholder holds leases on.
          </EmptyState>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Train</Th>
                <Th>Route</Th>
                <Th>Compartment</Th>
                <Th>Lease amount</Th>
                <Th>Valid</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {leaseholder.leases.map((lease) => {
                const expired = lease.validTo !== null && lease.validTo < today;
                return (
                  <tr key={lease.id}>
                    <Td>
                      <p className="font-mono font-semibold">{lease.trainNumber}</p>
                      {lease.trainName ? (
                        <p className="text-xs text-slate-500">{lease.trainName}</p>
                      ) : null}
                    </Td>
                    <Td className="font-mono text-xs">
                      {lease.fromStation?.code ?? '?'} → {lease.toStation?.code ?? '?'}
                    </Td>
                    <Td>
                      {lease.compartment ?? '–'}
                      {lease.capacityKg ? (
                        <span className="block text-xs text-slate-500">
                          {lease.capacityKg.toLocaleString('en-IN')} kg
                        </span>
                      ) : null}
                    </Td>
                    <Td>
                      {lease.leaseAmountPaise == null ? '–' : formatInr(lease.leaseAmountPaise)}
                    </Td>
                    <Td>
                      {formatDate(lease.validFrom)} – {formatDate(lease.validTo)}{' '}
                      {expired ? <Badge tone="red">Expired</Badge> : null}
                    </Td>
                    <Td className="text-right">
                      <div className="flex justify-end gap-3">
                        <Link
                          href={`/admin/leaseholders/${id}/leases/${lease.id}`}
                          className="py-2 font-medium text-brand-700 hover:underline"
                        >
                          Edit
                        </Link>
                        <DeleteLeaseButton
                          leaseholderId={id}
                          leaseId={lease.id}
                          trainNumber={lease.trainNumber}
                        />
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </section>
      <PortalLogins owner={{ kind: 'LEASEHOLDER', id }} users={logins} canManage={canManage} />
      <DocumentsSection
        ownerType="LEASEHOLDER"
        ownerId={id}
        revalidate={`/admin/leaseholders/${id}`}
      />
    </div>
  );
}
