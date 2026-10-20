import {
  BILLING_CYCLE_LABELS,
  can,
  formatInr,
  type LoadingAgentBalance,
  type LoadingChargeDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ChargesTable } from '@/components/loading-charges';
import { Card, EmptyState, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { requireAdminUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Loading agents' };

export default async function LoadingAgentsPage() {
  const { user } = await requireAdminUser();
  const [balances, pending] = await Promise.all([
    adminFetch<LoadingAgentBalance[]>('/loading-agents'),
    adminFetch<LoadingChargeDto[]>('/loading-charges?status=PENDING'),
  ]);
  const canApprove = can(user.permissions, 'loadingPayments', 'EDIT');
  const owed = balances.reduce((s, b) => s + b.balancePaise, 0);

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title="Loading agents"
        description="What loading agents at hubs charged for cartage, labour, railway freight and leases, and what you still owe them. Separate from the To Pay money agents owe you."
      />

      {pending.length ? (
        <Card className="border-amber-200 p-5">
          <h2 className="mb-1 font-semibold text-slate-900">
            Waiting for approval ({pending.length})
          </h2>
          <p className="mb-3 text-sm text-slate-600">
            Charges entered by loading agents or by staff who can&apos;t approve. They are not owed
            until approved.
          </p>
          <ChargesTable
            charges={pending}
            canApprove={canApprove}
            revalidate="/admin/loading-agents"
            showAgent
          />
        </Card>
      ) : null}

      {balances.length === 0 ? (
        <EmptyState title="No loading agents yet">
          Add an agent to a hub under Masters → Loading hubs; their charges and payments appear
          here.
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Loading agent</Th>
              <Th>Billed</Th>
              <Th className="text-right">Approved charges</Th>
              <Th className="text-right">Paid</Th>
              <Th className="text-right">Owed to them</Th>
              <Th className="text-right">Waiting approval</Th>
            </tr>
          </thead>
          <tbody>
            {balances.map((b) => (
              <tr key={b.agent.id} className="hover:bg-slate-50">
                <Td>
                  <Link
                    href={`/admin/loading-agents/${b.agent.id}`}
                    className="font-medium text-brand-700 hover:underline"
                  >
                    {b.agent.name}
                  </Link>
                  <span className="block text-xs text-slate-500">{b.agent.phone}</span>
                </Td>
                <Td>{BILLING_CYCLE_LABELS[b.billingCycle]}</Td>
                <Td className="text-right tabular-nums">{formatInr(b.approvedPaise)}</Td>
                <Td className="text-right tabular-nums">{formatInr(b.paidPaise)}</Td>
                <Td className="text-right font-semibold tabular-nums">
                  {b.balancePaise ? (
                    <span className="text-amber-800">{formatInr(b.balancePaise)}</span>
                  ) : (
                    '–'
                  )}
                </Td>
                <Td className="text-right tabular-nums">
                  {b.pendingCount ? `${b.pendingCount} · ${formatInr(b.pendingPaise)}` : '–'}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {owed ? (
        <p className="text-sm text-slate-600">
          You owe loading agents <strong>{formatInr(owed)}</strong> in total for approved charges.
        </p>
      ) : null}
    </div>
  );
}
