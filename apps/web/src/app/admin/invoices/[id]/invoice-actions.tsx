'use client';

import { PAYMENT_MODE_LABELS, PAYMENT_MODES } from '@railivo/shared';
import { useActionState, useState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import { WithHint } from '@/components/hint';
import { buttonClass } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { cancelInvoiceAction, payInvoiceAction } from '../actions';

const input =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

export function PayInvoiceForm({ id, duePaise }: { id: string; duePaise: number }) {
  const [state, action] = useActionState<FormState, FormData>(payInvoiceAction.bind(null, id), {});
  const errors = state.fieldErrors ?? {};
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return (
    <form key={state.success} action={action} className="space-y-3">
      <FormAlert state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">
          Amount received (₹)
          <input
            name="amount"
            inputMode="decimal"
            defaultValue={duePaise / 100}
            required
            className={input}
          />
          {errors.amountPaise ? (
            <span className="mt-1 block text-sm text-red-600">{errors.amountPaise}</span>
          ) : null}
        </label>
        <label className="block text-sm font-medium text-slate-700">
          TDS deducted (₹)
          <input name="tds" inputMode="decimal" className={input} />
          {errors.tdsPaise ? (
            <span className="mt-1 block text-sm text-red-600">{errors.tdsPaise}</span>
          ) : null}
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Mode
          <select name="mode" defaultValue="BANK_TRANSFER" className={input}>
            {PAYMENT_MODES.map((m) => (
              <option key={m} value={m}>
                {PAYMENT_MODE_LABELS[m]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Received on
          <input name="receivedOn" type="date" defaultValue={today} className={input} />
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Reference
        <input name="reference" maxLength={80} placeholder="UTR / cheque no." className={input} />
      </label>
      <SubmitButton
        pendingText="Saving…"
        hint="Settles the bill's bilties oldest first and makes one money receipt. Money and TDS together can't be more than what is still due."
      >
        Record payment
      </SubmitButton>
    </form>
  );
}

export function CancelInvoiceForm({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<FormState, FormData>(
    cancelInvoiceAction.bind(null, id),
    {},
  );
  if (!open) {
    return (
      <WithHint hint="Only while nothing has been received against it. The number stays, marked cancelled, and its bilties can go on a new bill.">
        <button type="button" onClick={() => setOpen(true)} className={buttonClass('danger')}>
          Cancel bill
        </button>
      </WithHint>
    );
  }
  return (
    <form action={action} className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3">
      <FormAlert state={state} />
      <label className="block text-sm font-medium text-red-900">
        Why is this bill being cancelled?
        <input name="reason" required className={input} />
      </label>
      <div className="flex gap-2">
        <SubmitButton variant="danger" pendingText="Cancelling…">
          Cancel this bill
        </SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className={buttonClass('secondary')}>
          Keep it
        </button>
      </div>
    </form>
  );
}
