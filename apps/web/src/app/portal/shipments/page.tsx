import {
  PORTAL_STAGE_LABELS,
  PORTAL_STAGES,
  type PortalBiltyRow,
  type PortalStage,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ShipmentList } from '../shipment-list';

export const metadata: Metadata = { title: 'Shipments' };

export default async function PortalShipments({
  searchParams,
}: {
  searchParams: Promise<{ stage?: string }>;
}) {
  const { stage: asked } = await searchParams;
  const stage = PORTAL_STAGES.includes(asked as PortalStage) ? (asked as PortalStage) : undefined;
  const rows = await adminFetch<PortalBiltyRow[]>(
    `/portal/bilties${stage ? `?stage=${stage}` : ''}`,
  );
  const tab = (value: PortalStage | undefined, label: string) => (
    <Link
      key={label}
      href={value ? `/portal/shipments?stage=${value}` : '/portal/shipments'}
      aria-current={stage === value ? 'page' : undefined}
      className={`rounded-full px-3 py-1 text-sm font-medium ${
        stage === value
          ? 'bg-ink text-white shadow-float'
          : 'bg-white text-slate-700 shadow-soft hover:text-ink'
      }`}
    >
      {label}
    </Link>
  );
  return (
    <div>
      <PageHeader title="Shipments" description="Every bilty you send or receive." />
      <div className="mb-4 flex flex-wrap gap-2">
        {tab(undefined, 'All')}
        {PORTAL_STAGES.map((s) => tab(s, PORTAL_STAGE_LABELS[s]))}
      </div>
      {rows.length ? (
        <ShipmentList rows={rows} />
      ) : (
        <EmptyState title="Nothing here">
          {stage ? 'No shipments at this stage right now.' : 'No shipments yet.'}
        </EmptyState>
      )}
    </div>
  );
}
