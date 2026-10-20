import { type AgentBalance, formatInr } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDay } from '@/lib/dates';

export const metadata: Metadata = { title: 'Agent balances' };

export default async function AgentBalancesPage() {
  const balances = await adminFetch<AgentBalance[]>('/agent-balances');
  const total = balances.reduce((sum, b) => sum + b.outstandingPaise, 0);
  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Agent balances"
        description="To Pay collected by agents, less their service charge, that they still have to send."
      />
      {balances.length === 0 ? (
        <EmptyState title="No agent has collected To Pay yet" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Agent</Th>
              <Th className="text-right">Collected</Th>
              <Th className="text-right">Service charges</Th>
              <Th className="text-right">Sent</Th>
              <Th className="text-right">Still to send</Th>
              <Th>Oldest unsent</Th>
            </tr>
          </thead>
          <tbody>
            {balances.map((b) => (
              <tr key={b.agent.id} className="hover:bg-slate-50">
                <Td>
                  <Link
                    href={`/admin/agent-balances/${b.agent.id}`}
                    className="font-medium text-brand-700 hover:underline"
                  >
                    {b.agent.name}
                  </Link>
                  <span className="block text-xs text-slate-500">{b.agent.phone}</span>
                </Td>
                <Td className="text-right tabular-nums">{formatInr(b.collectedPaise)}</Td>
                <Td className="text-right tabular-nums">{formatInr(b.serviceChargePaise)}</Td>
                <Td className="text-right tabular-nums">{formatInr(b.remittedPaise)}</Td>
                <Td className="text-right font-semibold tabular-nums">
                  {b.outstandingPaise ? (
                    <span className="text-amber-800">{formatInr(b.outstandingPaise)}</span>
                  ) : (
                    '–'
                  )}
                </Td>
                <Td>{b.oldestUnremittedOn ? formatDay(b.oldestUnremittedOn) : '–'}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {total ? (
        <p className="mt-3 text-sm text-slate-600">
          Agents still have to send <strong>{formatInr(total)}</strong> in total.
        </p>
      ) : null}
    </div>
  );
}
