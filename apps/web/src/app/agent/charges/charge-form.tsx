'use client';

import { useActionState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import type { FormState } from '@/lib/forms';
import { agentChargeAction } from './actions';

const inputClass =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm shadow-soft';

function today() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function AgentChargeForm({
  agentId,
  types,
  loads,
  dispatches,
}: {
  agentId: string;
  types: string[];
  loads: { id: string; label: string }[];
  dispatches: { id: string; label: string }[];
}) {
  const [state, action] = useActionState<FormState, FormData>(
    agentChargeAction.bind(null, agentId),
    {},
  );
  const errors = state.fieldErrors ?? {};
  return (
    <form key={state.success} action={action} className="space-y-3">
      <FormAlert state={state} />
      <label className="block text-sm font-medium text-slate-700">
        For
        <select name="for" required className={inputClass}>
          {loads.length ? (
            <optgroup label="Loads (trains)">
              {loads.map((l) => (
                <option key={l.id} value={`load:${l.id}`}>
                  {l.label}
                </option>
              ))}
            </optgroup>
          ) : null}
          {dispatches.length ? (
            <optgroup label="Dispatches to your hub">
              {dispatches.map((d) => (
                <option key={d.id} value={`dispatch:${d.id}`}>
                  {d.label}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
        {errors.loadId ? (
          <span className="mt-1 block text-sm text-red-600">{errors.loadId}</span>
        ) : null}
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium text-slate-700">
          Charge
          <select name="type" className={inputClass}>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Amount (₹)
          <input name="amount" inputMode="decimal" required className={inputClass} />
          {errors.amountPaise ? (
            <span className="mt-1 block text-sm text-red-600">{errors.amountPaise}</span>
          ) : null}
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Date
        <input name="chargedOn" type="date" defaultValue={today()} className={inputClass} />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Note (optional)
        <input
          name="note"
          maxLength={300}
          placeholder="e.g. 8 labourers at SBT"
          className={inputClass}
        />
      </label>
      <SubmitButton
        pendingText="Sending…"
        hint="The office checks and approves it. Approved charges are added to what they owe you and appear on your statement."
      >
        Send charge
      </SubmitButton>
    </form>
  );
}
