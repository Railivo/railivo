import { can, type TaskAssignees, type TaskDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, LinkButton, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { requireAdminUser } from '@/lib/session';
import { NewTaskForm, TaskCard } from './task-widgets';

export const metadata: Metadata = { title: 'Tasks' };

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ view: v }, { user }] = await Promise.all([searchParams, requireAdminUser()]);
  const canEdit = can(user.permissions, 'tasks', 'EDIT');
  const canFull = can(user.permissions, 'tasks', 'FULL');
  const view = v === 'all' && canFull ? 'all' : v === 'done' ? 'done' : 'mine';
  const [tasks, assignees] = await Promise.all([
    adminFetch<TaskDto[]>(`/office-tasks?view=${view}`),
    canEdit ? adminFetch<TaskAssignees>('/office-tasks/assignees') : Promise.resolve(null),
  ]);
  const overdue = tasks.filter((t) => t.overdue).length;
  const tabs = [
    { key: 'mine', label: 'My tasks' },
    ...(canFull ? [{ key: 'all', label: 'Everyone' }] : []),
    { key: 'done', label: 'Done' },
  ];

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Tasks"
        description={
          view === 'done'
            ? 'Recently finished tasks.'
            : `${tasks.length} open${overdue ? ` · ${overdue} overdue` : ''}. Tasks from rules close by themselves once the work is done.`
        }
        actions={
          canFull ? (
            <LinkButton href="/admin/tasks/rules" variant="secondary">
              Task rules
            </LinkButton>
          ) : null
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/admin/tasks?view=${t.key}`}
            aria-current={t.key === view ? 'page' : undefined}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
              t.key === view
                ? 'bg-ink text-white shadow-float'
                : 'bg-white text-slate-700 shadow-soft hover:text-ink'
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>
      {assignees && view !== 'done' ? (
        <div className="mb-4">
          <NewTaskForm assignees={assignees} />
        </div>
      ) : null}
      {tasks.length === 0 ? (
        <EmptyState title={view === 'done' ? 'Nothing finished yet' : 'All clear: no open tasks'} />
      ) : (
        <div className="space-y-3">
          {tasks.map((t, i) => (
            <TaskCard key={t.id} task={t} canManage={canEdit} order={Math.min(i, 10)} />
          ))}
        </div>
      )}
    </div>
  );
}
