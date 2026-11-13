import type { ApprovalDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApprovalCard } from './approval-card';

export const metadata: Metadata = { title: 'Approvals' };

export default async function ApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view } = await searchParams;
  const decided = view === 'decided';
  const rows = await adminFetch<ApprovalDto[]>(
    decided ? '/approvals' : '/approvals?status=PENDING',
  );
  const list = decided ? rows.filter((r) => r.status !== 'PENDING') : rows;
  const tab = (on: boolean) =>
    `rounded-full px-3 py-1.5 font-semibold ${on ? 'bg-ink text-white' : 'bg-white text-slate-700 shadow-soft'}`;
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader
        title="Approvals"
        description="Bilties waiting for a manager’s yes or no. A bilty priced more than the floor below the rate master is booked but held, so it can’t be loaded, until someone approves it. Set the floor in Settings → Company."
      />
      <div className="flex gap-2 text-sm">
        <Link
          href="/admin/approvals"
          aria-current={decided ? undefined : 'page'}
          className={tab(!decided)}
        >
          Waiting
        </Link>
        <Link
          href="/admin/approvals?view=decided"
          aria-current={decided ? 'page' : undefined}
          className={tab(decided)}
        >
          Decided
        </Link>
      </div>
      {list.length === 0 ? (
        <EmptyState title={decided ? 'Nothing decided yet' : 'Nothing waiting for approval'} />
      ) : (
        list.map((a) => <ApprovalCard key={a.id} a={a} />)
      )}
    </div>
  );
}
