import type { ApprovalDto } from '@railivo/shared';
import { ApprovalCard } from '@/app/admin/approvals/approval-card';
import { adminFetch } from '@/lib/admin';

/** On a held bilty: the approval it is waiting for, or the last no and what to do next. */
export async function BiltyApprovals({ biltyId }: { biltyId: string }) {
  const rows = await adminFetch<ApprovalDto[]>(`/approvals?entityId=${biltyId}`).catch(
    () => [] as ApprovalDto[],
  );
  const latest = rows[0];
  if (!latest || (latest.status !== 'PENDING' && latest.status !== 'REJECTED')) return null;
  return (
    <div className="space-y-2">
      <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
        {latest.status === 'PENDING'
          ? 'On hold until a manager approves the price. It can’t be loaded meanwhile.'
          : 'The price was rejected. Edit the bilty to raise the freight (it is released by itself once within the floor), or cancel it.'}
      </p>
      <ApprovalCard a={latest} showBilty={false} />
    </div>
  );
}
