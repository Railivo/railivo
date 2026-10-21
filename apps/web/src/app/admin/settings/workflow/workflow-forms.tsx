'use client';

import {
  CHECKLIST_STEPS,
  SHIPMENT_STATUS_LABELS,
  type ShipmentStatus,
  WORKFLOW_APPLIES_TO,
  WORKFLOW_APPLIES_TO_LABELS,
  WORKFLOW_COMMON_STEPS,
  WORKFLOW_FIELDS,
  type WorkflowRuleDto,
  type WorkflowStepDto,
} from '@railivo/shared';
import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { FormAlert } from '@/components/form';
import { Hint } from '@/components/hint';
import { buttonClass } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveWorkflowRuleAction, saveWorkflowStepAction } from './actions';

const input =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50';

function Save({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass('secondary')}>
      {pending ? 'Saving…' : label}
    </button>
  );
}

function FieldError({ state, name }: { state: FormState; name: string }) {
  const error = state.fieldErrors?.[name];
  return error ? <span className="mt-1 block text-sm text-red-600">{error}</span> : null;
}

function StatusSelect({
  name,
  label,
  value,
  onChange,
  disabled,
}: {
  name: string;
  label: string;
  value?: ShipmentStatus;
  onChange?: (s: ShipmentStatus) => void;
  disabled: boolean;
}) {
  return (
    <select
      name={name}
      aria-label={label}
      defaultValue={value ?? 'HANDED_TO_RAIL'}
      disabled={disabled}
      onChange={(e) => onChange?.(e.target.value as ShipmentStatus)}
      className={input}
    >
      {WORKFLOW_COMMON_STEPS.map((s) => (
        <option key={s} value={s}>
          {SHIPMENT_STATUS_LABELS[s]}
        </option>
      ))}
    </select>
  );
}

/** What the rule does, in one line, for the closed card. */
function summary(r: WorkflowRuleDto, roles: { id: string; name: string }[]) {
  const parts: string[] = [];
  if (r.appliesTo !== 'ANY') parts.push(WORKFLOW_APPLIES_TO_LABELS[r.appliesTo]);
  if (r.when) parts.push(`when ${r.when}`);
  if (r.require) parts.push(`needs ${r.require}`);
  if (r.checklist.length) parts.push(`checklist of ${r.checklist.length}`);
  if (r.roleIds.length)
    parts.push(
      `only ${r.roleIds.map((id) => roles.find((x) => x.id === id)?.name ?? 'a removed role').join(', ')}`,
    );
  return parts.join(' · ');
}

/** One workflow rule, or the "add" form when `rule` is undefined. */
export function WorkflowRuleForm({
  rule,
  roles,
  canEdit,
}: {
  rule?: WorkflowRuleDto;
  roles: { id: string; name: string }[];
  canEdit: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveWorkflowRuleAction.bind(null, rule?.id ?? null),
    {},
  );
  const [status, setStatus] = useState<ShipmentStatus>(rule?.toStatus ?? 'HANDED_TO_RAIL');
  const checklistAllowed = CHECKLIST_STEPS.includes(status);
  return (
    <details
      className="border-b border-slate-100 px-4 py-3"
      open={!rule || Boolean(state.error || state.fieldErrors)}
    >
      <summary className="cursor-pointer">
        {rule ? (
          <span>
            <span className="font-medium text-slate-900">{rule.name}</span>
            <span className="ml-2 text-xs text-slate-500">
              before “{SHIPMENT_STATUS_LABELS[rule.toStatus]}”
            </span>
            {rule.isActive ? null : (
              <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                Off
              </span>
            )}
            <span className="mt-0.5 block font-mono text-xs text-brand-700">
              {summary(rule, roles)}
            </span>
          </span>
        ) : (
          <span className="font-semibold text-brand-700">Add a rule</span>
        )}
      </summary>
      <form action={action} className="mt-3 grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
        <FormAlert state={state} />
        <label className="block text-sm font-medium text-slate-700">
          Name
          <input
            name="name"
            defaultValue={rule?.name}
            placeholder="e.g. PWB before loading"
            required
            disabled={!canEdit}
            className={input}
          />
          <FieldError state={state} name="name" />
        </label>
        <div className="block text-sm font-medium text-slate-700">
          Before the step
          <StatusSelect
            name="toStatus"
            label="Before the step"
            value={rule?.toStatus}
            onChange={setStatus}
            disabled={!canEdit}
          />
        </div>
        <label className="block text-sm font-medium text-slate-700">
          Who it applies to
          <select
            name="appliesTo"
            defaultValue={rule?.appliesTo ?? 'ANY'}
            disabled={!canEdit}
            className={input}
          >
            {WORKFLOW_APPLIES_TO.map((a) => (
              <option key={a} value={a}>
                {WORKFLOW_APPLIES_TO_LABELS[a]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          <span className="flex items-center gap-1.5">
            Only when (optional)
            <Hint>
              The rule applies only to bilties where this holds, e.g.{' '}
              <code>mode = &apos;RAIL&apos;</code> or <code>payment_type = &apos;TO_PAY&apos;</code>
              . Empty: every bilty.
            </Hint>
          </span>
          <input
            name="when"
            defaultValue={rule?.when ?? ''}
            placeholder="e.g. mode = 'RAIL'"
            disabled={!canEdit}
            className={`${input} font-mono`}
          />
          <FieldError state={state} name="when" />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          <span className="flex items-center gap-1.5">
            Check (optional)
            <Hint>
              Must hold for the step to go ahead, e.g. <code>pwb_number != &apos;&apos;</code> or{' '}
              <code>pod_photos &gt; 0</code>. If it doesn’t, the step is refused with your message.
            </Hint>
          </span>
          <input
            name="require"
            defaultValue={rule?.require ?? ''}
            placeholder="e.g. pwb_number != ''"
            disabled={!canEdit}
            className={`${input} font-mono`}
          />
          <FieldError state={state} name="require" />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Message when the check fails
          <input
            name="message"
            defaultValue={rule?.message ?? ''}
            placeholder="e.g. Enter the PWB number before marking loaded"
            disabled={!canEdit}
            className={input}
          />
          <FieldError state={state} name="message" />
        </label>
        <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
          <span className="flex items-center gap-1.5">
            Checklist to tick (optional, one item per line)
            <Hint>
              Shown on the load and delivery screens; the person must tick every item before the
              step goes ahead. Only the load and delivery steps have checklists.
            </Hint>
          </span>
          <textarea
            name="checklist"
            rows={3}
            defaultValue={rule?.checklist.join('\n')}
            placeholder={'e.g. Seal intact\nCount matches the manifest'}
            disabled={!canEdit || !checklistAllowed}
            className={input}
          />
          {checklistAllowed ? null : (
            <span className="mt-1 block text-xs text-slate-500">
              This step has no screen to tick a checklist on; use a check instead.
            </span>
          )}
          <FieldError state={state} name="checklist" />
        </label>
        <fieldset className="text-sm sm:col-span-2">
          <legend className="font-medium text-slate-700">
            Only these roles may do the step (none ticked: anyone allowed to do it)
          </legend>
          {roles.length ? (
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              {roles.map((r) => (
                <label key={r.id} className="flex items-center gap-2 text-slate-700">
                  <input
                    type="checkbox"
                    name="roleIds"
                    value={r.id}
                    defaultChecked={rule?.roleIds.includes(r.id)}
                    disabled={!canEdit}
                    className="h-4 w-4"
                  />
                  {r.name}
                </label>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-xs text-slate-500">
              Roles are shown to people who can see Users and roles.
            </p>
          )}
        </fieldset>
        <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
          {rule ? (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                name="isActive"
                defaultChecked={rule.isActive}
                disabled={!canEdit}
                className="h-4 w-4"
              />
              On
            </label>
          ) : null}
          {canEdit ? <Save label={rule ? 'Save rule' : 'Add rule'} /> : null}
        </div>
      </form>
    </details>
  );
}

/** One sub-step row, or the "add" row when `step` is undefined. */
export function WorkflowStepForm({ step, canEdit }: { step?: WorkflowStepDto; canEdit: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(
    saveWorkflowStepAction.bind(null, step?.id ?? null),
    {},
  );
  const error = state.fieldErrors?.name;
  return (
    <form action={action} className="border-b border-slate-100 px-4 py-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_14rem_5rem_auto_auto] sm:items-center">
        <input
          name="name"
          defaultValue={step?.name}
          placeholder="New sub-step, e.g. Packed"
          aria-label="Sub-step name"
          required
          disabled={!canEdit}
          className={`${input} mt-0`}
        />
        <div className="-mt-1">
          <StatusSelect
            name="status"
            label="Status"
            value={step?.status ?? 'LR_GENERATED'}
            disabled={!canEdit}
          />
        </div>
        <input
          name="sortOrder"
          defaultValue={step?.sortOrder ?? 100}
          aria-label="Order"
          inputMode="numeric"
          disabled={!canEdit}
          className={`${input} mt-0`}
        />
        {step ? (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={step.isActive}
              disabled={!canEdit}
              className="h-4 w-4"
            />
            Active
          </label>
        ) : (
          <span />
        )}
        {canEdit ? <Save label={step ? 'Save' : 'Add'} /> : <span />}
      </div>
      {error || state.error || state.success ? (
        <div className="mt-2">
          {error ? <p className="text-sm text-red-600">{error}</p> : <FormAlert state={state} />}
        </div>
      ) : null}
    </form>
  );
}

/** The fields rules can use, for the help panel. */
export function WorkflowFieldList({ customKeys }: { customKeys: string[] }) {
  return (
    <p className="text-xs text-slate-500">
      Fields you can use:{' '}
      {WORKFLOW_FIELDS.map((f, i) => (
        <span key={f.name}>
          {i ? ', ' : ''}
          <code className="text-brand-700">{f.name}</code> ({f.label})
        </span>
      ))}
      {customKeys.map((k) => (
        <span key={k}>
          , <code className="text-brand-700">{k}</code>
        </span>
      ))}
      . Text goes in single quotes; <code>!= &apos;&apos;</code> means “is filled in”.
    </p>
  );
}
