'use client';

import {
  type BranchDto,
  PAYMENT_TYPE_LABELS,
  PAYMENT_TYPES,
  paiseToRupeesInput,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_TRIGGER_KEYS,
  TASK_TRIGGERS,
  type TaskAssignees,
  type TaskRuleDto,
  type TaskTrigger,
  TRANSPORT_MODE_LABELS,
  TRANSPORT_MODES,
} from '@railivo/shared';
import Link from 'next/link';
import { useActionState, useState, useTransition } from 'react';
import { CheckboxField, FormAlert, SubmitButton, TextField } from '@/components/form';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { deleteRuleAction, saveRuleAction } from '../actions';

const inputClass =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

function Chips({
  name,
  options,
  selected,
}: {
  name: string;
  options: { value: string; label: string }[];
  selected: string[];
}) {
  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      {options.map((o) => (
        <label key={o.value} className="cursor-pointer">
          <input
            type="checkbox"
            name={name}
            value={o.value}
            defaultChecked={selected.includes(o.value)}
            className="peer sr-only"
          />
          <span className="inline-flex rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 shadow-soft transition peer-checked:border-ink peer-checked:bg-ink peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-brand-300">
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
}

/** "When [trigger] and [conditions], create a task for [who], due in [hours]". */
export function RuleForm({
  rule,
  branches,
  assignees,
}: {
  rule?: TaskRuleDto;
  branches: BranchDto[];
  assignees: TaskAssignees;
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveRuleAction.bind(null, rule?.id ?? null),
    {},
  );
  const [trigger, setTrigger] = useState<TaskTrigger>(rule?.trigger ?? 'LOAD_NEEDS_TRAIN');
  const [deleting, startDelete] = useTransition();
  const [deleteError, setDeleteError] = useState<string>();
  const info = TASK_TRIGGERS[trigger];
  const shows = (c: string) => (info.conditions as readonly string[]).includes(c);
  const cond = rule?.conditions;
  const escalateTo = rule?.escalateToUserId
    ? `user:${rule.escalateToUserId}`
    : rule?.escalateToRoleId
      ? `role:${rule.escalateToRoleId}`
      : '';
  const assigned = rule?.assigneeUserId
    ? `user:${rule.assigneeUserId}`
    : rule?.assigneeRoleId
      ? `role:${rule.assigneeRoleId}`
      : '';

  return (
    <Card className="max-w-3xl p-6">
      <form action={action} className="space-y-6">
        <FormAlert state={state} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Rule name"
            name="name"
            state={state}
            defaultValue={rule?.name}
            required
          />
          <div className="flex items-end">
            <CheckboxField
              label="Rule is on"
              name="enabled"
              defaultChecked={rule?.enabled ?? true}
            />
          </div>
        </div>

        <section className="space-y-3 rounded-2xl bg-canvas p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">When</p>
          <select
            name="trigger"
            value={trigger}
            onChange={(e) => setTrigger(e.target.value as TaskTrigger)}
            aria-label="When"
            className={inputClass}
          >
            {TASK_TRIGGER_KEYS.map((k) => (
              <option key={k} value={k}>
                {TASK_TRIGGERS[k].label}
              </option>
            ))}
          </select>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">And</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {shows('minAgeHours') ? (
              <label className="text-sm font-medium text-slate-700">
                It has lasted at least (hours)
                <input
                  name="minAgeHours"
                  type="number"
                  min={0}
                  defaultValue={cond?.minAgeHours ?? 0}
                  className={inputClass}
                />
              </label>
            ) : null}
            {shows('minAmountPaise') ? (
              <label className="text-sm font-medium text-slate-700">
                Amount is at least (₹)
                <input
                  name="minAmount"
                  inputMode="decimal"
                  defaultValue={cond?.minAmountPaise ? paiseToRupeesInput(cond.minAmountPaise) : ''}
                  className={inputClass}
                />
              </label>
            ) : null}
            {shows('branchIds') && branches.length > 1 ? (
              <div className="text-sm font-medium text-slate-700 sm:col-span-2">
                Branches (none ticked = all)
                <Chips
                  name="branchId"
                  options={branches.map((b) => ({ value: b.id, label: b.code }))}
                  selected={cond?.branchIds ?? []}
                />
              </div>
            ) : null}
            {shows('modes') ? (
              <div className="text-sm font-medium text-slate-700">
                Modes (none = all)
                <Chips
                  name="mode"
                  options={TRANSPORT_MODES.map((m) => ({
                    value: m,
                    label: TRANSPORT_MODE_LABELS[m],
                  }))}
                  selected={cond?.modes ?? []}
                />
              </div>
            ) : null}
            {shows('paymentTypes') ? (
              <div className="text-sm font-medium text-slate-700">
                Payment (none = all)
                <Chips
                  name="paymentType"
                  options={PAYMENT_TYPES.map((p) => ({ value: p, label: PAYMENT_TYPE_LABELS[p] }))}
                  selected={cond?.paymentTypes ?? []}
                />
              </div>
            ) : null}
          </div>
        </section>

        <section className="space-y-3 rounded-2xl bg-canvas p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Then create a task
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="text-sm font-medium text-slate-700">
              For
              <select name="assignee" defaultValue={assigned} className={inputClass}>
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
            <label className="text-sm font-medium text-slate-700">
              Due in (hours)
              <input
                name="dueInHours"
                type="number"
                min={0}
                defaultValue={rule?.dueInHours ?? 4}
                className={inputClass}
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Priority
              <select
                name="priority"
                defaultValue={rule?.priority ?? 'NORMAL'}
                className={inputClass}
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {TASK_PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <TextField
            label="Task title"
            name="titleTemplate"
            state={state}
            defaultValue={rule?.titleTemplate}
            placeholder={info.title}
            hint="{ref} becomes the bilty, load or agent. Leave blank for the standard title."
          />
        </section>

        <section className="space-y-3 rounded-2xl bg-canvas p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            If it is still open
          </p>
          <p className="text-sm text-slate-500">
            Optional. A task still open this long after it is due moves to a manager, at high
            priority, once. Leave the hours empty for no escalation.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700">
              Hours past due
              <input
                name="escalateAfterHours"
                type="number"
                min={1}
                defaultValue={rule?.escalateAfterHours ?? ''}
                placeholder="e.g. 24"
                className={inputClass}
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Then it goes to
              <select name="escalateTo" defaultValue={escalateTo} className={inputClass}>
                <option value="">Choose…</option>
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
              {state.fieldErrors?.escalateToRoleId ? (
                <span className="mt-1 block text-sm text-red-600">
                  {state.fieldErrors.escalateToRoleId}
                </span>
              ) : null}
            </label>
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-2">
          <SubmitButton>{rule ? 'Save rule' : 'Create rule'}</SubmitButton>
          <Link href="/admin/tasks/rules" className={buttonClass('secondary')}>
            Cancel
          </Link>
          {rule ? (
            <button
              type="button"
              disabled={deleting}
              className={`${buttonClass('danger')} ml-auto`}
              onClick={() =>
                startDelete(async () => {
                  const r = await deleteRuleAction(rule.id);
                  setDeleteError(r.error);
                })
              }
            >
              {deleting ? 'Deleting…' : 'Delete rule'}
            </button>
          ) : null}
        </div>
        {deleteError ? <p className="text-sm text-red-700">{deleteError}</p> : null}
      </form>
    </Card>
  );
}
