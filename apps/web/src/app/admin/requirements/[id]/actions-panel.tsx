'use client';

import type { RequirementDto } from '@railivo/shared';
import { useActionState, useState, useTransition } from 'react';
import { FormAlert, SubmitButton, TextAreaField } from '@/components/form';
import { Hint } from '@/components/hint';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import {
  assignRequirementAction,
  declineRequirementAction,
  moveRequirementAction,
} from '../actions';

export interface AssigneeOption {
  value: string;
  label: string;
}

/** Give it to a leaseholder or agent (again, to move it to someone else). */
export function AssignForm({
  r,
  leaseholders,
  agents,
}: {
  r: RequirementDto;
  leaseholders: AssigneeOption[];
  agents: AssigneeOption[];
}) {
  const [state, action] = useActionState<FormState, FormData>(
    assignRequirementAction.bind(null, r.id),
    {},
  );
  const current = r.assignee ? `${r.assignee.type}:${r.assignee.id}` : '';
  const [pick, setPick] = useState(current);
  const toAgent = pick.startsWith('AGENT:');
  const error = state.fieldErrors?.assignee;
  return (
    <Card className="p-5">
      <form action={action} className="space-y-4">
        <h2 className="font-semibold text-slate-900">
          {r.assignee ? 'Give it to someone else' : 'Assign'}
        </h2>
        <FormAlert state={state} />
        <label className="block text-sm font-medium text-slate-700">
          Who takes it
          <select
            name="assignee"
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            aria-invalid={error ? true : undefined}
            className="mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft"
          >
            <option value="">Choose…</option>
            {leaseholders.length ? (
              <optgroup label="Leaseholders">
                {leaseholders.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {agents.length ? (
              <optgroup label="Agents">
                {agents.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>
          {error ? <span className="mt-1 block text-sm text-red-600">{error}</span> : null}
        </label>
        <label className="flex items-start gap-2 text-sm text-slate-800">
          <input
            type="checkbox"
            name="shareContact"
            // An agent picking up needs the customer; a leaseholder usually doesn't.
            key={toAgent && r.pickup ? 'agent-pickup' : 'other'}
            defaultChecked={r.assignee ? r.shareContact : toAgent && r.pickup}
            className="mt-0.5 h-4 w-4"
          />
          <span>
            Show them the customer’s name, mobile and pickup address
            <span className="block text-xs text-slate-500">
              Off: their link shows the route, date and goods only, and the customer stays with the
              office.
            </span>
          </span>
        </label>
        <TextAreaField
          label="Note for them"
          name="note"
          rows={2}
          state={state}
          defaultValue={r.assignNote}
        />
        <SubmitButton
          pendingText="Assigning…"
          hint="Marks it Assigned to the person you chose. Then use “Send” to give them a private link with the details."
        >
          {r.assignee ? 'Move to them' : 'Assign'}
        </SubmitButton>
      </form>
    </Card>
  );
}

export function DeclineForm({ id }: { id: string }) {
  const [state, action] = useActionState<FormState, FormData>(
    declineRequirementAction.bind(null, id),
    {},
  );
  return (
    <Card className="p-5">
      <form action={action} className="space-y-3">
        <h2 className="font-semibold text-slate-900">Decline</h2>
        <FormAlert state={state} />
        <TextAreaField
          label="Why"
          name="reason"
          rows={2}
          state={state}
          placeholder="e.g. No space on that route this week"
        />
        <SubmitButton
          variant="secondary"
          pendingText="Declining…"
          hint="Closes it as Declined with your reason. Any link sent for it stops working. It can be reopened later."
        >
          Decline
        </SubmitButton>
      </form>
    </Card>
  );
}

/** "Take back" from the assignee, or "Reopen" a declined one. */
export function MoveButton({
  id,
  step,
  label,
  hint,
}: {
  id: string;
  step: 'release' | 'reopen';
  label: string;
  hint: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await moveRequirementAction(id, step);
            setError(r.error);
          })
        }
        className={buttonClass('secondary')}
      >
        {pending ? 'Working…' : label}
      </button>
      <Hint>{hint}</Hint>
      {error ? <span className="text-sm text-red-600">{error}</span> : null}
    </span>
  );
}
