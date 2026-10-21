import {
  type AuthUser,
  type BiltyDto,
  type BiltyEventDto,
  can,
  SHIPMENT_STATUS_LABELS,
  type WorkflowStepDto,
} from '@railivo/shared';
import { Card } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDateTime } from '@/lib/dates';
import { SubStepButton } from './sub-step-button';

/**
 * The company's own sub-steps for the bilty's current status (Settings → Workflow), with the
 * ones done since the bilty reached it.
 */
export async function SubSteps({
  bilty,
  events,
  user,
}: {
  bilty: BiltyDto;
  events: BiltyEventDto[];
  user: AuthUser;
}) {
  const steps = (
    await adminFetch<WorkflowStepDto[]>('/workflow/steps').catch(() => [] as WorkflowStepDto[])
  ).filter((s) => s.isActive && s.status === bilty.status);
  if (!steps.length) return null;
  // Events come oldest first; only what happened since the bilty last reached this status counts.
  const reached = events.findLastIndex((e) => e.toStatus === bilty.status && !e.label);
  const since = events.slice(reached + 1);
  const canMark = can(user.permissions, 'bilties', 'EDIT');
  return (
    <Card className="p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Steps while “{SHIPMENT_STATUS_LABELS[bilty.status]}”
      </p>
      <ul className="mt-2 divide-y divide-slate-100">
        {steps.map((step) => {
          const done = since.find((e) => e.label === step.name);
          return (
            <li key={step.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="text-sm text-slate-900">
                {done ? '✓ ' : ''}
                {step.name}
              </span>
              {done ? (
                <span className="text-xs text-slate-500">
                  {done.actorName ?? 'Done'} · {formatDateTime(done.createdAt)}
                </span>
              ) : canMark ? (
                <SubStepButton biltyId={bilty.id} stepId={step.id} name={step.name} />
              ) : (
                <span className="text-xs text-slate-500">Not done yet</span>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
