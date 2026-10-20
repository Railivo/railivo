import { type AgentStatement, formatInr, PAYMENT_MODE_LABELS } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CancelPaymentButton } from '@/components/delivery-forms';
import { Card, EmptyState, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import { userCan } from '@/lib/session';
import { cancelRemittanceAction, remittanceAction } from '../actions';
import { RemittanceForm } from './remittance-form';

export const metadata: Metadata = { title: 'Agent balance' };

export default async function AgentStatementPage({
  params,
}: {
  params: Promise<{ agentId: string }>;
}) {
  const { agentId } = await params;
  const [s, canRecord, canPart] = await Promise.all([
    adminFetch<AgentStatement>(`/agent-balances/${agentId}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    userCan('deliveries', 'FULL'),
    userCan('agentPartPayments', 'FULL'),
  ]);
  const b = s.balance;

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={b.agent.name}
        description={`${b.agent.phone} · collected ${formatInr(b.collectedPaise)} · service charges ${formatInr(b.serviceChargePaise)} · sent ${formatInr(b.remittedPaise)}`}
        back={{ href: '/admin/agent-balances', label: 'Agent balances' }}
      />

      <Card className="p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Not sent yet</h2>
          <p className="text-lg font-semibold text-amber-800">{formatInr(b.outstandingPaise)}</p>
        </div>
        {s.unremitted.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            Everything this agent collected has been sent.
          </p>
        ) : canRecord ? (
          <RemittanceForm
            action={remittanceAction.bind(null, agentId)}
            collections={s.unremitted}
            canPart={canPart}
          />
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {s.unremitted.map((c) => (
              <li key={c.id} className="flex justify-between py-1.5">
                <span className="font-mono text-xs">{c.biltyNumber}</span>
                <span className="tabular-nums">{formatInr(c.agentDuePaise - c.remittedPaise)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <section>
        <h2 className="mb-2 font-semibold text-slate-900">Money received from this agent</h2>
        {s.remittances.length === 0 ? (
          <EmptyState title="Nothing received yet" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Mode</Th>
                <Th className="text-right">Bilties</Th>
                <Th className="text-right">Amount</Th>
                <Th>Recorded by</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {s.remittances.map((r) => (
                <tr key={r.id} className={r.cancelledAt ? 'text-slate-400' : undefined}>
                  <Td>{formatDay(r.receivedOn)}</Td>
                  <Td>
                    {PAYMENT_MODE_LABELS[r.mode]}
                    {r.reference ? (
                      <span className="block text-xs text-slate-500">{r.reference}</span>
                    ) : null}
                  </Td>
                  <Td className="text-right tabular-nums">{r.collections}</Td>
                  <Td className="text-right tabular-nums">{formatInr(r.amountPaise)}</Td>
                  <Td>{r.createdByName ?? '–'}</Td>
                  <Td className="text-right">
                    {r.cancelledAt ? (
                      <span className="text-xs">Cancelled: {r.cancelReason}</span>
                    ) : canRecord ? (
                      <CancelPaymentButton
                        action={cancelRemittanceAction.bind(null, agentId, r.id)}
                      />
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>
    </div>
  );
}
