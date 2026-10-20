'use client';

import { useActionState, useState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import { WithHint } from '@/components/hint';
import { buttonClass } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { cancelBiltyAction } from '../actions';

export function CancelBiltyForm({ id, number }: { id: string; number: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<FormState, FormData>(cancelBiltyAction.bind(null, id), {});

  if (!open) {
    return (
      <WithHint hint="Cancels the bilty with a reason. The number is kept, marked cancelled, and stays in reports. A bilty on a load or a hub dispatch must be taken off it first.">
        <button type="button" className={buttonClass('danger')} onClick={() => setOpen(true)}>
          Cancel bilty
        </button>
      </WithHint>
    );
  }
  return (
    <form
      action={action}
      className="w-full space-y-2 rounded-lg border border-red-200 bg-red-50 p-4 sm:w-96"
    >
      <FormAlert state={state} />
      <label htmlFor="reason" className="block text-sm font-medium text-red-900">
        Why is {number} being cancelled?
      </label>
      <input
        id="reason"
        name="reason"
        required
        className="block w-full rounded-xl border border-red-300 px-3 py-2 text-sm"
      />
      {state.fieldErrors?.reason ? (
        <p className="text-sm text-red-700">{state.fieldErrors.reason}</p>
      ) : null}
      <div className="flex gap-2">
        <SubmitButton variant="danger" pendingText="Cancelling…">
          Cancel this bilty
        </SubmitButton>
        <button type="button" className={buttonClass('secondary')} onClick={() => setOpen(false)}>
          Keep it
        </button>
      </div>
      <p className="text-xs text-red-800">
        The number stays used and the bilty is kept, marked cancelled.
      </p>
    </form>
  );
}
