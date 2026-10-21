'use client';

import type { WorkflowChecklistDto } from '@railivo/shared';
import { type ReactNode, useActionState, useState } from 'react';
import type { FormState } from '@/lib/forms';
import { FormAlert, SubmitButton } from './form';
import { WithHint } from './hint';
import { buttonClass } from './ui';

/** Small forms for one action on a page (loads, dispatches): a server action and its message. */

export type Action = (prev: FormState, form: FormData) => Promise<FormState>;

export const inputClass =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm';

export function NoteField({ label = 'Note (optional)' }: { label?: string }) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <input name="note" maxLength={500} className={inputClass} />
    </label>
  );
}

export function ActionForm({
  action,
  children,
  className = 'space-y-3',
}: {
  action: Action;
  children: (state: FormState) => ReactNode;
  className?: string;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, {});
  return (
    <form action={formAction} className={className}>
      <FormAlert state={state} />
      {children(state)}
    </form>
  );
}

/** A submit button that asks first, for actions that are hard to undo. */
export function ConfirmSubmit({
  children,
  variant,
  confirm,
  hint,
}: {
  children: ReactNode;
  variant: 'primary' | 'danger';
  confirm?: string;
  hint?: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  if (!confirm || asking) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {asking ? <span className="text-sm text-slate-700">{confirm}</span> : null}
        <SubmitButton variant={variant} pendingText="Saving…" hint={asking ? undefined : hint}>
          {asking ? 'Yes, go ahead' : children}
        </SubmitButton>
        {asking ? (
          <button
            type="button"
            className={buttonClass('secondary')}
            onClick={() => setAsking(false)}
          >
            No
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <WithHint hint={hint}>
      <button type="button" className={buttonClass(variant)} onClick={() => setAsking(true)}>
        {children}
      </button>
    </WithHint>
  );
}

/** A ticked list of bilties submitted as `biltyId`, with select-all. */
export function BiltyChecklist({
  rows,
  defaultChecked,
  render,
}: {
  rows: { id: string; number: string }[];
  defaultChecked: boolean;
  render: (row: { id: string; number: string }) => ReactNode;
}) {
  const [checked, setChecked] = useState(
    () => new Set(defaultChecked ? rows.map((r) => r.id) : []),
  );
  const all = rows.length > 0 && checked.size === rows.length;
  return (
    <div className="rounded-xl border border-slate-200">
      <label className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={all}
          aria-label="Select all"
          onChange={() => setChecked(new Set(all ? [] : rows.map((r) => r.id)))}
          className="h-4 w-4"
        />
        Select all ({checked.size} of {rows.length})
      </label>
      <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
        {rows.map((row) => (
          <label
            key={row.id}
            className="flex cursor-pointer items-start gap-2 px-3 py-2 text-sm hover:bg-slate-50"
          >
            <input
              type="checkbox"
              name="biltyId"
              value={row.id}
              checked={checked.has(row.id)}
              onChange={() =>
                setChecked((current) => {
                  const next = new Set(current);
                  if (next.has(row.id)) next.delete(row.id);
                  else next.add(row.id);
                  return next;
                })
              }
              aria-label={row.number}
              className="mt-0.5 h-4 w-4"
            />
            <span className="min-w-0 flex-1">{render(row)}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

/**
 * The company's checklists for a step (Settings → Workflow). Each ticked item is sent as
 * `confirmed`; the API refuses the step until every item is ticked.
 */
export function WorkflowChecklists({
  lists,
  before,
}: {
  lists?: WorkflowChecklistDto[];
  /**
   * When one form makes several steps: which step these are for. The browser then can't insist
   * on them; the API still does.
   */
  before?: string;
}) {
  if (!lists?.length) return null;
  return (
    <div className="space-y-2">
      {lists.map((list) => (
        <fieldset key={list.ruleId} className="rounded-xl border border-amber-200 bg-amber-50 p-3">
          <legend className="px-1 text-sm font-medium text-amber-900">
            {before ? `Before “${before}”: ` : ''}
            {list.name}
          </legend>
          {list.items.map((item, i) => (
            <label key={item} className="flex items-start gap-2 py-0.5 text-sm text-slate-800">
              <input
                type="checkbox"
                name="confirmed"
                value={`${list.ruleId}:${i}`}
                required={!before}
                className="mt-0.5"
              />
              {item}
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}
