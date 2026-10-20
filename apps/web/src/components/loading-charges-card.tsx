import 'server-only';
import {
  type AgentDto,
  can,
  formatInr,
  type LoadingChargeDto,
  type Permissions,
} from '@railivo/shared';
import { adminFetch } from '@/lib/admin';
import { Hint } from './hint';
import { AddChargeForm, ChargesTable } from './loading-charges';
import { Card } from './ui';

/** Loading charges on a load or a hub dispatch page (docs/PLAN.md 5.5a). */
export async function LoadingChargesCard({
  target,
  revalidate,
  defaultAgentId,
  permissions,
  open,
}: {
  target: { loadId: string } | { dispatchId: string };
  revalidate: string;
  defaultAgentId?: string | null;
  permissions: Permissions;
  /** Whether charges can still be added (not cancelled). */
  open: boolean;
}) {
  const query = 'loadId' in target ? `loadId=${target.loadId}` : `dispatchId=${target.dispatchId}`;
  const canAdd = open && can(permissions, 'loads', 'EDIT');
  const [charges, types, agents] = await Promise.all([
    adminFetch<LoadingChargeDto[]>(`/loading-charges?${query}`),
    canAdd ? adminFetch<string[]>('/loading-charges/types') : Promise.resolve([] as string[]),
    canAdd ? adminFetch<AgentDto[]>('/agents') : Promise.resolve([] as AgentDto[]),
  ]);
  if (!charges.length && !canAdd) return null;
  const counted = charges.filter((c) => c.status !== 'REJECTED');
  const total = counted.reduce((s, c) => s + c.amountPaise, 0);
  const canApprove = can(permissions, 'loadingPayments', 'EDIT');

  return (
    <Card className="space-y-3 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-1 font-semibold text-slate-900">
          Loading charges
          <Hint>
            What the loading agent paid for this work: local cartage, labour, railway freight or
            lease. Approved charges are added to what you owe them (Money → Loading agents).
          </Hint>
        </h2>
        {counted.length ? <p className="text-sm text-slate-500">Total {formatInr(total)}</p> : null}
      </div>
      {charges.length ? (
        <ChargesTable
          charges={charges}
          canApprove={canApprove}
          revalidate={revalidate}
          showAgent
          showFor={false}
        />
      ) : null}
      {canAdd ? (
        <AddChargeForm
          target={
            'loadId' in target ? { loadId: target.loadId } : { dispatchId: target.dispatchId }
          }
          revalidate={revalidate}
          types={types}
          agents={agents.filter((a) => a.isActive).map((a) => ({ id: a.id, name: a.name }))}
          defaultAgentId={defaultAgentId}
          willApprove={canApprove}
        />
      ) : null}
    </Card>
  );
}
