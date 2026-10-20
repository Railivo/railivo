import { type AgentStatement, formatInr, PAYMENT_MODE_LABELS } from '@railivo/shared';
import type { Metadata } from 'next';
import { Card } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDay } from '@/lib/dates';

export const metadata: Metadata = { title: 'My To Pay' };

/** What the agent has collected and still has to send to the office. */
export default async function AgentBalancePage() {
  const s = await adminFetch<AgentStatement>('/agent/balance');
  const b = s.balance;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-slate-900">My To Pay</h1>
      <Card className="p-4">
        <p className="text-sm text-slate-500">Still to send to the office</p>
        <p className="text-2xl font-bold text-slate-900">{formatInr(b.outstandingPaise)}</p>
        <dl className="mt-3 grid grid-cols-2 gap-1 text-sm">
          <dt className="text-slate-500">Collected</dt>
          <dd className="text-right">{formatInr(b.collectedPaise)}</dd>
          <dt className="text-slate-500">Your service charges</dt>
          <dd className="text-right">{formatInr(b.serviceChargePaise)}</dd>
          <dt className="text-slate-500">Already sent</dt>
          <dd className="text-right">{formatInr(b.remittedPaise)}</dd>
        </dl>
      </Card>

      <section>
        <h2 className="mb-2 font-semibold text-slate-900">Not sent yet</h2>
        {s.unremitted.length === 0 ? (
          <p className="text-sm text-slate-500">Nothing. Thank you!</p>
        ) : (
          <Card className="divide-y divide-slate-100">
            {s.unremitted.map((c) => (
              <div key={c.id} className="flex justify-between gap-2 px-4 py-2 text-sm">
                <span>
                  <span className="font-mono text-xs font-semibold">{c.biltyNumber}</span>
                  <span className="block text-xs text-slate-500">
                    {formatDay(c.receivedOn)} · collected {formatInr(c.amountPaise)}
                    {c.serviceChargePaise
                      ? ` − your charge ${formatInr(c.serviceChargePaise)}`
                      : ''}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">
                  {formatInr(c.agentDuePaise - c.remittedPaise)}
                </span>
              </div>
            ))}
          </Card>
        )}
      </section>

      {s.remittances.length ? (
        <section>
          <h2 className="mb-2 font-semibold text-slate-900">Sent to the office</h2>
          <Card className="divide-y divide-slate-100">
            {s.remittances
              .filter((r) => !r.cancelledAt)
              .map((r) => (
                <div key={r.id} className="flex justify-between px-4 py-2 text-sm">
                  <span>
                    {formatDay(r.receivedOn)} · {PAYMENT_MODE_LABELS[r.mode]}
                    {r.reference ? ` · ${r.reference}` : ''}
                  </span>
                  <span className="tabular-nums">{formatInr(r.amountPaise)}</span>
                </div>
              ))}
          </Card>
        </section>
      ) : null}
    </div>
  );
}
