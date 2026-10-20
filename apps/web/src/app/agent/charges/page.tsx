import {
  type DispatchListItem,
  formatInr,
  type LoadingChargeDto,
  type LoadingPaymentDto,
  type LoadListItem,
  PAYMENT_MODE_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import { ChargeStatusBadge } from '@/components/loading-charges';
import { Card, EmptyState } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDay } from '@/lib/dates';
import { AgentChargeForm } from './charge-form';

export const metadata: Metadata = { title: 'My charges' };

interface Mine {
  agentId: string;
  types: string[];
  balancePaise: number;
  pendingPaise: number;
  charges: LoadingChargeDto[];
  payments: LoadingPaymentDto[];
}

/** For loading agents: what they charged for hub work, what is approved and what was paid. */
export default async function AgentChargesPage() {
  const [mine, loads, dispatches] = await Promise.all([
    adminFetch<Mine>('/agent/loading-charges'),
    adminFetch<LoadListItem[]>('/agent/loads'),
    adminFetch<DispatchListItem[]>('/agent/hub/dispatches'),
  ]);
  const recentLoads = loads
    .filter((l) => l.status !== 'CANCELLED')
    .slice(0, 30)
    .map((l) => ({
      id: l.id,
      label: `${l.number} · ${l.originCode} → ${l.destinationCode ?? 'several'}${l.trainNumber ? ` · ${l.trainNumber}` : ''}`,
    }));
  const recentDispatches = dispatches.map((d) => ({
    id: d.id,
    label: `${d.number} · sent ${formatDay(d.sentOn)}${d.vehicleNumber ? ` · ${d.vehicleNumber}` : ''}`,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">My charges</h1>
        <p className="text-sm text-slate-500">
          Cartage, labour, railway freight and lease you paid for loading. The office approves them
          and pays you on your statement.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Owed to you
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{formatInr(mine.balancePaise)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Waiting approval
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-800">
            {formatInr(mine.pendingPaise)}
          </p>
        </Card>
      </div>

      <Card className="p-4">
        <h2 className="mb-3 font-semibold text-slate-900">Add a charge</h2>
        {recentLoads.length || recentDispatches.length ? (
          <AgentChargeForm
            agentId={mine.agentId}
            types={mine.types}
            loads={recentLoads}
            dispatches={recentDispatches}
          />
        ) : (
          <p className="text-sm text-slate-500">
            Charges are entered against a load or a dispatch. None are open for you yet.
          </p>
        )}
      </Card>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Charges</h2>
        {mine.charges.length === 0 ? (
          <EmptyState title="No charges yet" />
        ) : (
          mine.charges.map((c) => (
            <Card key={c.id} className="flex items-start justify-between gap-3 p-4">
              <div className="text-sm">
                <p className="font-medium text-slate-900">{c.type}</p>
                <p className="text-slate-500">
                  {formatDay(c.chargedOn)} · {c.load?.number ?? c.dispatch?.number}
                </p>
                {c.note ? <p className="text-xs text-slate-500">{c.note}</p> : null}
                {c.rejectReason ? (
                  <p className="text-xs text-red-700">Rejected: {c.rejectReason}</p>
                ) : null}
              </div>
              <div className="text-right">
                <p className="font-semibold tabular-nums">{formatInr(c.amountPaise)}</p>
                <ChargeStatusBadge charge={c} />
              </div>
            </Card>
          ))
        )}
      </section>

      {mine.payments.length ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Payments to you
          </h2>
          {mine.payments.map((p) => (
            <Card key={p.id} className="flex justify-between gap-3 p-4 text-sm">
              <span>
                {formatDay(p.paidOn)} · {PAYMENT_MODE_LABELS[p.mode]}
                {p.reference ? ` · ${p.reference}` : ''}
              </span>
              <span className="font-semibold tabular-nums text-rail">
                {formatInr(p.amountPaise)}
              </span>
            </Card>
          ))}
        </section>
      ) : null}
    </div>
  );
}
