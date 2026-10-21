'use client';

import type { LoadBiltyRow, WorkflowChecklistDto } from '@railivo/shared';
import { useActionState } from 'react';
import { WorkflowChecklists } from '@/components/action-forms';
import { FormAlert, SubmitButton } from '@/components/form';
import type { FormState } from '@/lib/forms';
import { agentLoadAction } from '../actions';

const HINTS = {
  loaded:
    'Press when every parcel on this load is inside the train. The office is told straight away.',
  arrived:
    'Press when the train has reached your station. Then tick each parcel you take into the parcel office.',
  receive:
    'Tick only the parcels you have in hand. Anything not ticked stays as missing until you receive it.',
} as const;

export function AgentStepForm({
  loadId,
  step,
  label,
  bilties,
  checklists,
}: {
  loadId: string;
  step: 'loaded' | 'arrived' | 'receive';
  label: string;
  /** For receiving: the bilties to tick. */
  bilties?: LoadBiltyRow[];
  checklists?: WorkflowChecklistDto[];
}) {
  const [state, action] = useActionState<FormState, FormData>(
    agentLoadAction.bind(null, loadId, step),
    {},
  );
  return (
    <form action={action} className="space-y-3">
      <FormAlert state={state} />
      {bilties ? (
        <fieldset className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          <legend className="sr-only">Bilties received</legend>
          {bilties.map((b) => (
            <label key={b.id} className="flex items-start gap-3 px-3 py-3 text-sm">
              <input
                type="checkbox"
                name="biltyId"
                value={b.id}
                defaultChecked
                className="mt-0.5 h-5 w-5"
              />
              <span>
                <span className="block font-mono text-xs font-semibold">{b.number}</span>
                {b.consigneeName} · {b.packages} pkg
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <WorkflowChecklists lists={checklists} />
      <label className="block text-sm font-medium text-slate-700">
        Note (optional)
        <input
          name="note"
          maxLength={500}
          className="mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm"
        />
      </label>
      <SubmitButton pendingText="Saving…" hint={HINTS[step]}>
        {label}
      </SubmitButton>
    </form>
  );
}
