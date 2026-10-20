'use client';

import {
  type CollectionDto,
  formatInr,
  PAYMENT_MODE_LABELS,
  PAYMENT_MODES,
  paiseToRupeesInput,
} from '@railivo/shared';
import { useActionState, useState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import type { FormState } from '@/lib/forms';

const inputClass = 'mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm';

/** Tick the collections the agent's money covers; the amount follows the ticks. */
export function RemittanceForm({
  action,
  collections,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  collections: CollectionDto[];
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, {});
  const [ticked, setTicked] = useState(() => new Set(collections.map((c) => c.id)));
  const total = collections
    .filter((c) => ticked.has(c.id))
    .reduce((sum, c) => sum + c.agentDuePaise, 0);

  return (
    <form key={collections.map((c) => c.id).join()} action={formAction} className="mt-3 space-y-4">
      <FormAlert state={state} />
      <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
        {collections.map((c) => (
          <label
            key={c.id}
            className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50"
          >
            <input
              type="checkbox"
              name="collectionId"
              value={c.id}
              checked={ticked.has(c.id)}
              onChange={() =>
                setTicked((cur) => {
                  const next = new Set(cur);
                  if (next.has(c.id)) next.delete(c.id);
                  else next.add(c.id);
                  return next;
                })
              }
              aria-label={c.biltyNumber}
              className="h-4 w-4"
            />
            <span className="flex-1">
              <span className="font-mono text-xs font-semibold">{c.biltyNumber}</span>
              <span className="ml-2 text-slate-500">
                {c.receivedOn} · collected {formatInr(c.amountPaise)}
                {c.serviceChargePaise ? ` − charge ${formatInr(c.serviceChargePaise)}` : ''}
              </span>
            </span>
            <span className="tabular-nums font-medium">{formatInr(c.agentDuePaise)}</span>
          </label>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <label htmlFor="amount" className="block text-sm font-medium text-slate-700">
            Amount received (₹)
          </label>
          <input
            id="amount"
            name="amount"
            inputMode="decimal"
            key={total}
            defaultValue={paiseToRupeesInput(total)}
            className={inputClass}
          />
          {state.fieldErrors?.amountPaise ? (
            <p className="mt-1 text-sm text-red-600">{state.fieldErrors.amountPaise}</p>
          ) : (
            <p className="mt-1 text-xs text-slate-500">Ticked: {formatInr(total)}</p>
          )}
        </div>
        <div>
          <label htmlFor="mode" className="block text-sm font-medium text-slate-700">
            Mode
          </label>
          <select id="mode" name="mode" defaultValue="BANK_TRANSFER" className={inputClass}>
            {PAYMENT_MODES.map((m) => (
              <option key={m} value={m}>
                {PAYMENT_MODE_LABELS[m]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="reference" className="block text-sm font-medium text-slate-700">
            Reference
          </label>
          <input id="reference" name="reference" maxLength={80} className={inputClass} />
        </div>
        <div>
          <label htmlFor="receivedOn" className="block text-sm font-medium text-slate-700">
            Received on
          </label>
          <input
            id="receivedOn"
            name="receivedOn"
            type="date"
            defaultValue={new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })}
            className={inputClass}
          />
        </div>
      </div>
      <input
        name="note"
        placeholder="Note (optional)"
        aria-label="Note"
        maxLength={300}
        className={inputClass}
      />
      <SubmitButton pendingText="Saving…">Record money received</SubmitButton>
    </form>
  );
}
