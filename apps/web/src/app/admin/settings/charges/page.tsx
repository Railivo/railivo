import type { ChargeTypeDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { canEditSettings } from '../settings-editor';
import { ChargeTypeForm } from './charge-type-form';

export const metadata: Metadata = { title: 'Charge types' };

export default async function ChargeTypesPage() {
  const [charges, canEdit] = await Promise.all([
    adminFetch<ChargeTypeDto[]>('/settings/charge-types'),
    canEditSettings(),
  ]);
  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Charge types"
        description="Extra charges on a bilty, e.g. hamali, packing, docket. A charge can have a default amount, work its amount out with a formula (e.g. ₹5 × packages), and add itself to bilties when a condition holds (e.g. door delivery)."
      />
      <Card>
        <div className="hidden grid-cols-[1fr_9rem_5rem_auto_auto] gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500 sm:grid">
          <span>Charge</span>
          <span>Default (₹)</span>
          <span>Order</span>
          <span>Status</span>
          <span />
        </div>
        {charges.map((charge) => (
          <ChargeTypeForm key={`${charge.id}-${charge.name}`} charge={charge} canEdit={canEdit} />
        ))}
        {canEdit ? <ChargeTypeForm key={`new-${charges.length}`} canEdit /> : null}
      </Card>
    </div>
  );
}
