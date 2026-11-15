import {
  CLAIM_KIND_LABELS,
  CLAIM_STATUS_LABELS,
  CLAIM_STATUSES,
  type ClaimDto,
  type ClaimStatus,
  formatInr,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ClaimStatusBadge } from '@/components/claim-status-badge';
import { EmptyState, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDateTime } from '@/lib/dates';

export const metadata: Metadata = { title: 'Claims' };

const EMPTY: Record<ClaimStatus, string> = {
  OPEN: 'No new claims. Customers raise them from their portal; the office can raise one from a bilty.',
  INVESTIGATING: 'Nothing being looked into right now.',
  SETTLED: 'No claim settled yet.',
  REJECTED: 'Nothing rejected.',
};

export default async function ClaimsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status: asked } = await searchParams;
  const status: ClaimStatus = CLAIM_STATUSES.includes(asked as ClaimStatus)
    ? (asked as ClaimStatus)
    : 'OPEN';
  const rows = await adminFetch<ClaimDto[]>(`/claims?status=${status}`);
  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Claims"
        description="Damage, shortage or loss on a shipment. Look into each one, then settle it with an amount or reject it with a reason. To raise one, open the bilty."
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {CLAIM_STATUSES.map((s) => (
          <Link
            key={s}
            href={`/admin/claims?status=${s}`}
            aria-current={s === status ? 'page' : undefined}
            className={`rounded-full px-3 py-1 text-sm font-medium ${
              s === status
                ? 'bg-ink text-white shadow-float'
                : 'bg-white text-slate-700 shadow-soft hover:text-ink'
            }`}
          >
            {CLAIM_STATUS_LABELS[s]}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <EmptyState title={`No ${CLAIM_STATUS_LABELS[status].toLowerCase()} claims`}>
          {EMPTY[status]}
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Number</Th>
              <Th>Bilty</Th>
              <Th>Customer</Th>
              <Th>What happened</Th>
              <Th>Asked</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <Td>
                  <Link
                    href={`/admin/claims/${c.id}`}
                    className="font-mono font-semibold text-ink hover:underline"
                  >
                    {c.number}
                  </Link>
                  <div className="text-xs text-slate-500">{formatDateTime(c.createdAt)}</div>
                </Td>
                <Td>
                  <Link href={`/admin/bilties/${c.bilty.id}`} className="font-mono hover:underline">
                    {c.bilty.number}
                  </Link>
                </Td>
                <Td>
                  {c.party?.name ?? '—'}
                  <div className="text-xs text-slate-500">
                    {c.raisedBy === 'CUSTOMER' ? 'From their portal' : 'Raised by the office'}
                  </div>
                </Td>
                <Td>
                  {CLAIM_KIND_LABELS[c.kind]}
                  <div className="max-w-xs truncate text-xs text-slate-500">{c.description}</div>
                </Td>
                <Td>{c.claimedPaise != null ? formatInr(c.claimedPaise) : '—'}</Td>
                <Td>
                  <ClaimStatusBadge status={c.status} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
