import type { BranchDto, DispatchableBilty, HubDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { EmptyState, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { requirePermission } from '@/lib/session';
import { NewDispatchForm } from '../dispatch-form';

export const metadata: Metadata = { title: 'Send to a hub' };

export default async function NewDispatchPage({
  searchParams,
}: {
  searchParams: Promise<{ branchId?: string }>;
}) {
  const { user } = await requirePermission(['loads', 'EDIT']);
  const [branches, hubs] = await Promise.all([
    adminFetch<BranchDto[]>('/branches'),
    adminFetch<HubDto[]>('/hubs'),
  ]);
  const allowed = branches.filter(
    (b) => b.isActive && (!user.branchIds.length || user.branchIds.includes(b.id)),
  );
  const requested = (await searchParams).branchId;
  const branchId = allowed.find((b) => b.id === requested)?.id ?? allowed[0]?.id;
  const active = hubs.filter((h) => h.isActive);
  const back = { href: '/admin/dispatches', label: 'Hub dispatches' };

  if (!branchId || !active.length) {
    return (
      <>
        <PageHeader title="Send to a hub" back={back} />
        <EmptyState title={active.length ? 'No branch available' : 'No loading hubs yet'}>
          {active.length ? null : 'Add a hub under Masters → Loading hubs first.'}
        </EmptyState>
      </>
    );
  }
  const bilties = await adminFetch<DispatchableBilty[]>(
    `/hub-dispatches/dispatchable?branchId=${branchId}`,
  );
  return (
    <>
      <PageHeader
        title="Send to a hub"
        description="Tick the bilties going by road to the hub. The loading agent there confirms what arrives and loads them on trains."
        back={back}
      />
      <NewDispatchForm branches={allowed} branchId={branchId} hubs={active} bilties={bilties} />
    </>
  );
}
