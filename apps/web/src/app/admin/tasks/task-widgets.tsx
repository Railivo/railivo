'use client';

import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_REPEAT_LABELS,
  TASK_REPEATS,
  type TaskAssignees,
  type TaskDto,
} from '@railivo/shared';
import { CalendarClock, Check, Link2, Repeat, X } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState, useTransition } from 'react';
import { FormAlert, SubmitButton, TextField } from '@/components/form';
import { Hint } from '@/components/hint';
import { buttonClass } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { createTaskAction, taskStepAction } from './actions';

const inputClass =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

function when(iso: string) {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const PRIORITY_DOT = { HIGH: 'bg-brand-600', NORMAL: 'bg-mustard', LOW: 'bg-slate-300' } as const;

/** One task as a card: priority, due, who, link, and Done / Cancel. */
export function TaskCard({
  task,
  canManage,
  order,
}: {
  task: TaskDto;
  canManage: boolean;
  order: number;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [gone, setGone] = useState(false);
  if (gone) return null;
  const run = (step: 'done' | 'cancel') =>
    start(async () => {
      const r = await taskStepAction(task.id, step);
      if (r.error) setError(r.error);
      else setGone(true);
    });
  const open = task.status === 'OPEN';
  return (
    <div
      className={`rise flex flex-wrap items-start gap-3 rounded-3xl border bg-white p-4 shadow-soft ${
        task.overdue ? 'border-brand-200' : 'border-white/80'
      }`}
      style={{ '--i': order } as React.CSSProperties}
    >
      <span
        className={`mt-1.5 size-2.5 shrink-0 rounded-full ${PRIORITY_DOT[task.priority]}`}
        title={`${TASK_PRIORITY_LABELS[task.priority]} priority`}
      />
      <div className="min-w-0 flex-1">
        <p className={`font-semibold ${open ? 'text-ink' : 'text-slate-400 line-through'}`}>
          {task.title}
        </p>
        {task.notes ? <p className="mt-0.5 text-sm text-slate-500">{task.notes}</p> : null}
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
          {task.dueAt ? (
            <span
              className={`inline-flex items-center gap-1 ${task.overdue ? 'font-semibold text-brand-700' : ''}`}
            >
              <CalendarClock className="size-3.5" />
              {task.overdue ? 'Overdue · ' : 'Due '}
              {when(task.dueAt)}
            </span>
          ) : null}
          {task.repeat !== 'NONE' ? (
            <span className="inline-flex items-center gap-1">
              <Repeat className="size-3.5" /> {TASK_REPEAT_LABELS[task.repeat]}
            </span>
          ) : null}
          {task.escalatedAt && open ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 font-semibold text-red-700">
              Escalated {when(task.escalatedAt)}
            </span>
          ) : null}
          <span>
            For {task.assigneeUser?.name ?? task.assigneeRole?.name ?? 'everyone'}
            {task.rule ? ` · from rule "${task.rule.name}"` : ''}
          </span>
          {task.link ? (
            <Link
              href={task.link.href}
              className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"
            >
              <Link2 className="size-3.5" /> {task.link.label}
            </Link>
          ) : null}
          {!open && task.completedAt ? (
            <span>
              {task.status === 'DONE' ? 'Done' : 'Cancelled'} {when(task.completedAt)}
              {task.completedByName ? ` by ${task.completedByName}` : ''}
            </span>
          ) : null}
        </div>
        {error ? <p className="mt-1 text-xs text-red-700">{error}</p> : null}
      </div>
      {open ? (
        <div className="flex shrink-0 gap-1">
          {!task.rule && canManage ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => run('cancel')}
              aria-label={`Cancel "${task.title}"`}
              title="Cancel this task (it is no longer needed)"
              className="grid size-9 place-items-center rounded-full text-slate-400 hover:bg-red-50 hover:text-red-700"
            >
              <X className="size-4" />
            </button>
          ) : null}
          {task.rule ? (
            <Hint label="Why is there no Done button?">
              Railivo made this task from a rule. It closes by itself as soon as the work is done,
              for example when the train number is entered.
            </Hint>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={() => run('done')}
              title={
                task.repeat !== 'NONE'
                  ? 'Mark done; the next one is created for its next due date'
                  : 'Mark this task done'
              }
              className="inline-flex items-center gap-1 rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-white shadow-float hover:bg-ink-soft disabled:opacity-60"
            >
              <Check className="size-3.5" /> Done
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Adds a task: title, notes, who, when, priority, repeat. */
export function NewTaskForm({ assignees }: { assignees: TaskAssignees }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<FormState, FormData>(createTaskAction, {});
  if (!open) {
    return (
      <button type="button" className={buttonClass('primary')} onClick={() => setOpen(true)}>
        New task
      </button>
    );
  }
  return (
    <form
      key={state.success}
      action={action}
      className="rise w-full space-y-4 rounded-3xl border border-white/80 bg-white p-5 shadow-float"
    >
      <FormAlert state={state} />
      <TextField label="What needs doing?" name="title" state={state} required />
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="text-sm font-medium text-slate-700 sm:col-span-2">
          For
          <select name="assignee" defaultValue="" className={inputClass}>
            <option value="">Everyone with tasks</option>
            <optgroup label="Role">
              {assignees.roles.map((r) => (
                <option key={r.id} value={`role:${r.id}`}>
                  {r.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Person">
              {assignees.users.map((u) => (
                <option key={u.id} value={`user:${u.id}`}>
                  {u.name}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700 sm:col-span-2">
          Due
          <input type="datetime-local" name="dueAt" className={inputClass} />
        </label>
        <label className="text-sm font-medium text-slate-700 sm:col-span-2">
          Priority
          <select name="priority" defaultValue="NORMAL" className={inputClass}>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {TASK_PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700 sm:col-span-2">
          Repeat
          <select name="repeat" defaultValue="NONE" className={inputClass}>
            {TASK_REPEATS.map((r) => (
              <option key={r} value={r}>
                {TASK_REPEAT_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Notes
        <textarea name="notes" rows={2} maxLength={2000} className={inputClass} />
      </label>
      <div className="flex gap-2">
        <SubmitButton pendingText="Adding…">Add task</SubmitButton>
        <button type="button" className={buttonClass('secondary')} onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
    </form>
  );
}
