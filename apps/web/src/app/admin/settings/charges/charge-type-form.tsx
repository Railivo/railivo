'use client';

import { type ChargeTypeDto, paiseToRupeesInput } from '@railivo/shared';
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { FormAlert } from '@/components/form';
import { buttonClass } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveChargeTypeAction } from '../actions';

function Save({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass('secondary')}>
      {pending ? 'Saving…' : label}
    </button>
  );
}

const input =
  'block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50';

/** One row of the charge types list, or the "add" row when `charge` is undefined. */
export function ChargeTypeForm({ charge, canEdit }: { charge?: ChargeTypeDto; canEdit: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(
    saveChargeTypeAction.bind(null, charge?.id ?? null),
    {},
  );
  const error = state.fieldErrors?.name ?? state.fieldErrors?.defaultAmountPaise;

  return (
    <form
      action={action}
      className="grid gap-2 border-b border-slate-100 px-4 py-3 sm:grid-cols-[1fr_9rem_5rem_auto_auto] sm:items-center"
    >
      <input
        name="name"
        defaultValue={charge?.name}
        placeholder="New charge, e.g. Cartage"
        aria-label="Charge name"
        disabled={!canEdit}
        required
        className={input}
      />
      <input
        name="defaultAmount"
        defaultValue={
          charge?.defaultAmountPaise == null ? '' : paiseToRupeesInput(charge.defaultAmountPaise)
        }
        placeholder="Default ₹"
        aria-label="Default amount in rupees"
        inputMode="decimal"
        disabled={!canEdit}
        className={input}
      />
      <input
        name="sortOrder"
        defaultValue={charge?.sortOrder ?? 100}
        aria-label="Order"
        inputMode="numeric"
        disabled={!canEdit}
        className={input}
      />
      {charge ? (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={charge.isActive}
            disabled={!canEdit}
            className="h-4 w-4 rounded border-slate-300"
          />
          Active
        </label>
      ) : (
        <span />
      )}
      {canEdit ? <Save label={charge ? 'Save' : 'Add'} /> : <span />}
      {error || state.error || state.success ? (
        <div className="sm:col-span-5">
          {error ? <p className="text-sm text-red-600">{error}</p> : <FormAlert state={state} />}
        </div>
      ) : null}
    </form>
  );
}
