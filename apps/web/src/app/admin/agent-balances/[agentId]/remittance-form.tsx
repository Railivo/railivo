'use client';

import {
  type CollectionDto,
  formatInr,
  PAYMENT_MODE_LABELS,
  PAYMENT_MODES,
  paiseToRupeesInput,
  rupeesToPaise,
} from '@railivo/shared';
import { useActionState, useState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import type { FormState } from '@/lib/forms';

const inputClass =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm';

function remaining(c: CollectionDto) {
  return c.agentDuePaise - c.remittedPaise;
}

function typedPaise(value: string): number | null {
  const cleaned = value.replace(/[₹,\s]/g, '');
  if (!cleaned) return null;
  try {
    return rupeesToPaise(cleaned);
  } catch {
    return null;
  }
}

/**
 * Tick the collections the agent's money covers; the amount follows the ticks. With the
 * part-payment permission a smaller amount can be entered: it settles the oldest first.
 */
export function RemittanceForm({
  action,
  collections,
  canPart,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  collections: CollectionDto[];
  /** agentPartPayments:FULL */
  canPart: boolean;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, {});
  const [ticked, setTicked] = useState(() => new Set(collections.map((c) => c.id)));
  const total = collections
    .filter((c) => ticked.has(c.id))
    .reduce((sum, c) => sum + remaining(c), 0);
  const [amount, setAmount] = useState(paiseToRupeesInput(total));
  const typed = typedPaise(amount);
  const part = typed !== null && typed > 0 && typed < total;

  const toggle = (id: string) => {
    const next = new Set(ticked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setTicked(next);
    const sum = collections.filter((c) => next.has(c.id)).reduce((s, c) => s + remaining(c), 0);
    setAmount(paiseToRupeesInput(sum));
  };

  return (
    <form action={formAction} className="mt-3 space-y-4">
      <FormAlert state={state} />
      <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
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
              onChange={() => toggle(c.id)}
              aria-label={c.biltyNumber}
              className="h-4 w-4"
            />
            <span className="flex-1">
              <span className="font-mono text-xs font-semibold">{c.biltyNumber}</span>
              <span className="ml-2 text-slate-500">
                {c.receivedOn} · collected {formatInr(c.amountPaise)}
                {c.serviceChargePaise ? ` − charge ${formatInr(c.serviceChargePaise)}` : ''}
                {c.remittedPaise ? ` · ${formatInr(c.remittedPaise)} already sent` : ''}
              </span>
            </span>
            <span className="font-medium tabular-nums">{formatInr(remaining(c))}</span>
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
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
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

      {part ? (
        <p
          className={`rounded-xl px-3 py-2 text-sm ${canPart ? 'bg-amber-50 text-amber-900' : 'bg-red-50 text-red-800'}`}
        >
          {canPart
            ? `Part payment: ${formatInr(typed ?? 0)} of ${formatInr(total)}. It settles the oldest bilties first; ${formatInr(total - (typed ?? 0))} stays on the agent's balance. Say why in the note.`
            : `This is less than the ticked ${formatInr(total)}. Accepting part payments needs the "Agent part payments" permission; tick only the bilties this money covers instead.`}
        </p>
      ) : null}
      <div>
        <label htmlFor="note" className="block text-sm font-medium text-slate-700">
          Note{part ? <span className="text-red-600"> *</span> : null}
        </label>
        <input id="note" name="note" maxLength={300} required={part} className={inputClass} />
      </div>
      <SubmitButton
        pendingText="Saving…"
        hint="Records money the agent sent you, settling the ticked collections. Their balance goes down by this amount."
      >
        Record money received
      </SubmitButton>
    </form>
  );
}
