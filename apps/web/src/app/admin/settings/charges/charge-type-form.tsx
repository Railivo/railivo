'use client';

import { CHARGE_FORMULA_FIELDS, type ChargeTypeDto, paiseToRupeesInput } from '@railivo/shared';
import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { FormAlert } from '@/components/form';
import { Hint } from '@/components/hint';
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
const rupees = (paise: number | null | undefined) =>
  paise == null ? '' : paiseToRupeesInput(paise);

/** What the charge does, in one line, for the closed row. */
function summary(c: ChargeTypeDto) {
  const parts: string[] = [];
  if (c.formula) parts.push(`₹ = ${c.formula}`);
  if (c.autoApply)
    parts.push(c.applyWhen ? `added by itself when ${c.applyWhen}` : 'added to every bilty');
  if (c.minAmountPaise != null) parts.push(`min ₹${rupees(c.minAmountPaise)}`);
  if (c.maxAmountPaise != null) parts.push(`max ₹${rupees(c.maxAmountPaise)}`);
  if ((c.formula || c.autoApply) && !c.allowOverride) parts.push('amount locked');
  return parts.join(' · ');
}

/** One row of the charge types list, or the "add" row when `charge` is undefined. */
export function ChargeTypeForm({ charge, canEdit }: { charge?: ChargeTypeDto; canEdit: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(
    saveChargeTypeAction.bind(null, charge?.id ?? null),
    {},
  );
  const errors = state.fieldErrors ?? {};
  const error = errors.name ?? errors.defaultAmountPaise;
  const [auto, setAuto] = useState(charge?.autoApply ?? false);
  const calculated = Boolean(charge?.formula || charge?.autoApply);

  return (
    <form action={action} className="border-b border-slate-100 px-4 py-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_9rem_5rem_auto_auto] sm:items-center">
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
          defaultValue={rupees(charge?.defaultAmountPaise)}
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
      </div>
      {charge && calculated ? (
        <p className="mt-1 font-mono text-xs text-brand-700">{summary(charge)}</p>
      ) : null}
      <details
        className="mt-2"
        open={Boolean(errors.formula || errors.applyWhen || errors.maxAmountPaise)}
      >
        <summary className="cursor-pointer text-xs font-semibold text-slate-600">
          Calculation (optional): a formula, or add it to bilties by itself
        </summary>
        <div className="mt-3 grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
            <span className="flex items-center gap-1.5">
              Formula in rupees
              <Hint>
                Works out the amount from the bilty, e.g. <code>5 * packages</code>,{' '}
                <code>declared_value * 0.002</code>, <code>chargeable_weight * 2</code>,{' '}
                <code>if(mode = &apos;AIR&apos;, 200, 100)</code>. Leave empty to use the default
                amount.
              </Hint>
            </span>
            <input
              name="formula"
              defaultValue={charge?.formula ?? ''}
              disabled={!canEdit}
              placeholder="e.g. 5 * packages"
              className={`${input} mt-1 font-mono`}
            />
            {errors.formula ? (
              <span className="mt-1 block text-sm text-red-600">{errors.formula}</span>
            ) : null}
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
            <input
              type="checkbox"
              name="autoApply"
              checked={auto}
              onChange={(e) => setAuto(e.target.checked)}
              disabled={!canEdit}
              className="h-4 w-4"
            />
            Add it to bilties by itself
            <Hint>
              Ops don’t have to remember it: it is added to every bilty, or only when the condition
              below holds, and drops off when it no longer does.
            </Hint>
          </label>
          {auto ? (
            <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
              Only when (optional)
              <input
                name="applyWhen"
                defaultValue={charge?.applyWhen ?? ''}
                disabled={!canEdit}
                placeholder="e.g. delivery_type = 'DOOR'"
                className={`${input} mt-1 font-mono`}
              />
              {errors.applyWhen ? (
                <span className="mt-1 block text-sm text-red-600">{errors.applyWhen}</span>
              ) : null}
            </label>
          ) : null}
          <label className="block text-sm font-medium text-slate-700">
            Minimum ₹ (optional)
            <input
              name="minAmount"
              defaultValue={rupees(charge?.minAmountPaise)}
              inputMode="decimal"
              disabled={!canEdit}
              className={`${input} mt-1`}
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Maximum ₹ (optional)
            <input
              name="maxAmount"
              defaultValue={rupees(charge?.maxAmountPaise)}
              inputMode="decimal"
              disabled={!canEdit}
              className={`${input} mt-1`}
            />
            {errors.maxAmountPaise ? (
              <span className="mt-1 block text-sm text-red-600">{errors.maxAmountPaise}</span>
            ) : null}
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
            <input
              type="checkbox"
              name="allowOverride"
              defaultChecked={charge?.allowOverride ?? true}
              disabled={!canEdit}
              className="h-4 w-4"
            />
            Ops may change the worked-out amount on a bilty
          </label>
          <div className="text-xs text-slate-500 sm:col-span-2">
            Fields you can use:{' '}
            {CHARGE_FORMULA_FIELDS.map((f, i) => (
              <span key={f.name}>
                {i ? ', ' : ''}
                <code className="text-brand-700">{f.name}</code> ({f.label})
              </span>
            ))}
            . Money is in rupees and weight in kg.
          </div>
        </div>
      </details>
      {error || state.error || state.success ? (
        <div className="mt-2">
          {error ? <p className="text-sm text-red-600">{error}</p> : <FormAlert state={state} />}
        </div>
      ) : null}
    </form>
  );
}
