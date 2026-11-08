import {
  formatInr,
  TASK_PRIORITY_LABELS,
  TASK_TRIGGER_KEYS,
  TASK_TRIGGERS,
  type TaskRuleDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, LinkButton, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';

export const metadata: Metadata = { title: 'Task rules' };

function conditionsText(r: TaskRuleDto): string {
  const c = r.conditions;
  const parts: string[] = [];
  if (c.minAgeHours)
    parts.push(
      c.minAgeHours >= 48
        ? `after ${Math.round(c.minAgeHours / 24)} days`
        : `after ${c.minAgeHours} h`,
    );
  if (c.minAmountPaise) parts.push(`${formatInr(c.minAmountPaise)} or more`);
  if (c.modes.length) parts.push(c.modes.join(', ').toLowerCase());
  if (c.paymentTypes.length)
    parts.push(c.paymentTypes.join(', ').toLowerCase().replaceAll('_', ' '));
  if (c.branchIds.length) parts.push(`${c.branchIds.length} branch(es)`);
  return parts.length ? parts.join(' · ') : 'straight away';
}

export default async function TaskRulesPage() {
  const order = (r: TaskRuleDto) => TASK_TRIGGER_KEYS.indexOf(r.trigger);
  const rules = (await adminFetch<TaskRuleDto[]>('/task-rules')).sort(
    (a, b) => order(a) - order(b) || a.name.localeCompare(b.name),
  );
  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Task rules"
        description="When something needs doing, a rule creates the task, assigns it and closes it once the work is done."
        back={{ href: '/admin/tasks', label: 'Tasks' }}
        actions={<LinkButton href="/admin/tasks/rules/new">New rule</LinkButton>}
      />
      <div className="grid gap-3 md:grid-cols-2">
        {rules.map((r, i) => (
          <Link
            key={r.id}
            href={`/admin/tasks/rules/${r.id}`}
            className={`rise group block rounded-3xl border border-white/80 bg-white p-5 shadow-soft transition hover:-translate-y-0.5 hover:shadow-float ${
              r.enabled ? '' : 'opacity-60'
            }`}
            style={{ '--i': Math.min(i, 10) } as React.CSSProperties}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold text-ink">{r.name}</p>
              {r.enabled ? <Badge tone="green">On</Badge> : <Badge>Off</Badge>}
            </div>
            <p className="mt-2 text-sm text-slate-600">
              <span className="font-semibold text-ink">When</span> {TASK_TRIGGERS[r.trigger].label}{' '}
              · {conditionsText(r)}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              <span className="font-semibold text-ink">Then</span> a task for{' '}
              {r.assigneeUser?.name ?? r.assigneeRole?.name ?? 'everyone'}, due in {r.dueInHours} h,{' '}
              {TASK_PRIORITY_LABELS[r.priority].toLowerCase()} priority
            </p>
            {r.escalateAfterHours ? (
              <p className="mt-1 text-sm text-slate-600">
                <span className="font-semibold text-ink">Still open</span> {r.escalateAfterHours} h
                after it is due: goes to{' '}
                {r.escalateToUser?.name ?? r.escalateToRole?.name ?? 'nobody'}
              </p>
            ) : null}
            <p className="mt-3 text-xs font-semibold text-brand-700">{r.openTasks} open now</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
