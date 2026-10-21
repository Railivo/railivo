'use client';

import { useActionState, useState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import { WithHint } from '@/components/hint';
import { buttonClass } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { reverseVoucherAction } from '../../actions';

const input =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

/** Corrects a voucher with an opposite one; both stay in the books. */
export function ReverseVoucherForm({ id, date }: { id: string; date: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<FormState, FormData>(
    reverseVoucherAction.bind(null, id),
    {},
  );
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  if (!open) {
    return (
      <WithHint hint="Makes an opposite voucher that cancels this one. Both stay in the books with the reason, so the correction is visible to your CA.">
        <button type="button" onClick={() => setOpen(true)} className={buttonClass('danger')}>
          Reverse voucher
        </button>
      </WithHint>
    );
  }
  return (
    <form action={action} className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4">
      <FormAlert state={state} />
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <label className="block text-sm font-medium text-red-900">
          Reversal date
          <input type="date" name="date" min={date} defaultValue={today} className={input} />
        </label>
        <label className="block text-sm font-medium text-red-900">
          Why is it being reversed?
          <input name="reason" required minLength={3} maxLength={300} className={input} />
        </label>
      </div>
      <div className="flex gap-2">
        <SubmitButton variant="danger" pendingText="Reversing…">
          Reverse it
        </SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className={buttonClass('secondary')}>
          Keep it
        </button>
      </div>
    </form>
  );
}
