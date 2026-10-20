import {
  type AgentAreaSummary,
  type AgentBiltyItem,
  DELIVERY_TYPE_LABELS,
  formatInr,
  PAYMENT_TYPE_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { StatusBadge } from '@/app/admin/bilties/status-badge';
import { Card, EmptyState, SearchForm } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';

export const metadata: Metadata = { title: 'My bilties' };

function BiltyCard({ bilty, incoming }: { bilty: AgentBiltyItem; incoming: boolean }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-mono text-sm font-semibold text-slate-900">{bilty.number}</p>
          <p className="text-sm text-slate-600">
            {bilty.originCode ?? bilty.originCity} →{' '}
            {bilty.destinationCode ?? bilty.destinationCity}
            {bilty.vehicleNumber ? ` · Train ${bilty.vehicleNumber}` : ''}
          </p>
        </div>
        <StatusBadge status={bilty.status} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="text-slate-500">{incoming ? 'Receiver' : 'Sender'}</dt>
        <dd className="text-right">
          {incoming ? bilty.consigneeName : bilty.consignorName}
          {(incoming ? bilty.consigneeMobile : bilty.consignorMobile) ? (
            <a
              href={`tel:${incoming ? bilty.consigneeMobile : bilty.consignorMobile}`}
              className="block text-brand-700"
            >
              {incoming ? bilty.consigneeMobile : bilty.consignorMobile}
            </a>
          ) : null}
        </dd>
        <dt className="text-slate-500">Goods</dt>
        <dd className="text-right">
          {bilty.packages} pkg · {formatKg(bilty.chargeableWeightGrams)}
        </dd>
        {incoming ? (
          <>
            <dt className="text-slate-500">Delivery</dt>
            <dd className="text-right">{DELIVERY_TYPE_LABELS[bilty.deliveryType]}</dd>
            <dt className="text-slate-500">{PAYMENT_TYPE_LABELS[bilty.paymentType]}</dt>
            <dd className="text-right font-semibold">
              {bilty.paymentType === 'TO_PAY' && bilty.balancePaise > 0
                ? `Collect ${formatInr(bilty.balancePaise)}`
                : 'Nothing to collect'}
            </dd>
          </>
        ) : null}
      </dl>
    </Card>
  );
}

export default async function AgentHomePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; view?: string }>;
}) {
  const { q, view } = await searchParams;
  const data = await adminFetch<AgentAreaSummary>(
    `/agent/bilties${q ? `?search=${encodeURIComponent(q)}` : ''}`,
  );
  const outgoing = view === 'outgoing';
  const shown = data.bilties.filter((b) => (outgoing ? b.isOutgoing : b.isIncoming));
  const incomingCount = data.bilties.filter((b) => b.isIncoming).length;
  const outgoingCount = data.bilties.filter((b) => b.isOutgoing).length;
  const tab = (key: 'incoming' | 'outgoing', label: string, n: number) => {
    const active = (key === 'outgoing') === outgoing;
    const params = new URLSearchParams({ view: key, ...(q ? { q } : {}) });
    return (
      <Link
        href={`/agent?${params}`}
        aria-current={active ? 'page' : undefined}
        className={`flex-1 rounded-full px-3 py-2 text-center text-sm font-semibold transition ${
          active ? 'bg-ink text-white shadow-float' : 'bg-white text-slate-700 shadow-soft'
        }`}
      >
        {label} ({n})
      </Link>
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">{data.agent.name}</h1>
        <p className="text-sm text-slate-500">
          Your stations: {data.stations.map((s) => s.code).join(', ') || 'none yet'}
        </p>
      </div>
      <div className="flex gap-2">
        {tab('incoming', 'Arriving', incomingCount)}
        {tab('outgoing', 'Sending', outgoingCount)}
      </div>
      <SearchForm defaultValue={q} placeholder="Search bilty, party or train no.">
        <input type="hidden" name="view" value={outgoing ? 'outgoing' : 'incoming'} />
      </SearchForm>
      {shown.length === 0 ? (
        <EmptyState title={q ? 'No bilties match' : 'Nothing here right now'} />
      ) : (
        <div className="space-y-3">
          {shown.map((b) => (
            <BiltyCard key={b.id} bilty={b} incoming={!outgoing} />
          ))}
        </div>
      )}
      <p className="text-sm text-slate-500">
        To mark parcels loaded, arrived or received, open{' '}
        <Link href="/agent/loads" className="font-medium text-brand-700">
          Loads
        </Link>
        .
      </p>
    </div>
  );
}
