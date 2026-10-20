import type { LoadListItem } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LoadStatusBadge } from '@/app/admin/loads/status-badge';
import { Card, EmptyState } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { formatDay } from '@/lib/dates';
import { count } from '@/lib/text';

export const metadata: Metadata = { title: 'Loads' };

export default async function AgentLoadsPage() {
  const loads = await adminFetch<LoadListItem[]>('/agent/loads');
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Loads</h1>
        <p className="text-sm text-slate-500">
          Trains loading at, or bringing parcels to, your stations.
        </p>
      </div>
      {loads.length === 0 ? (
        <EmptyState title="No loads right now" />
      ) : (
        <div className="space-y-3">
          {loads.map((l) => (
            <Link key={l.id} href={`/agent/loads/${l.id}`} className="block">
              <Card className="p-4 hover:border-brand-300">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-sm font-semibold text-slate-900">{l.number}</p>
                    <p className="text-sm text-slate-600">
                      {l.originCode} → {l.destinationCode ?? 'several'}
                      {l.trainNumber ? ` · Train ${l.trainNumber}` : ''}
                      {l.departureDate ? ` · ${formatDay(l.departureDate)}` : ''}
                    </p>
                  </div>
                  <LoadStatusBadge status={l.status} />
                </div>
                <p className="mt-2 text-sm text-slate-500">
                  {count(l.bilties, 'bilty', 'bilties')} · {l.packages} pkg ·{' '}
                  {formatKg(l.chargeableWeightGrams)}
                </p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
