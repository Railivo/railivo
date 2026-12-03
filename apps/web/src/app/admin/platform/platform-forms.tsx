'use client';

import {
  PLAN_FEATURE_LABELS,
  PLAN_FEATURES,
  type PlanDto,
  type PlatformTenantDto,
  paiseToRupeesInput,
  SUBSCRIPTION_STATUS_LABELS,
  SUBSCRIPTION_STATUSES,
} from '@railivo/shared';
import { useState } from 'react';
import { ActionForm, inputClass } from '@/components/action-forms';
import { SubmitButton } from '@/components/form';
import { savePlanAction, setDomainAction, setTenantPlanAction } from './actions';

/** A company's plan and status (decision 0072). */
export function TenantPlanForm({ t, plans }: { t: PlatformTenantDto; plans: PlanDto[] }) {
  const [status, setStatus] = useState(t.status);
  return (
    <ActionForm
      action={setTenantPlanAction.bind(null, t.id)}
      className="flex flex-wrap items-end gap-2"
    >
      {(state) => (
        <>
          <label className="block text-xs font-medium text-slate-600">
            Plan
            <select
              name="planCode"
              defaultValue={t.plan?.code ?? ''}
              className={`${inputClass} mt-0.5`}
            >
              <option value="" disabled>
                Choose…
              </option>
              {plans
                .filter((p) => p.isActive || p.code === t.plan?.code)
                .map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Status
            <select
              name="status"
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
              className={`${inputClass} mt-0.5`}
            >
              {SUBSCRIPTION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {SUBSCRIPTION_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          {status === 'TRIAL' ? (
            <label className="block text-xs font-medium text-slate-600">
              Trial ends
              <input
                type="date"
                name="trialEndsAt"
                required
                defaultValue={t.trialEndsAt ?? ''}
                className={`${inputClass} mt-0.5`}
              />
            </label>
          ) : (
            <input type="hidden" name="trialEndsAt" value="" />
          )}
          <SubmitButton
            variant="secondary"
            pendingText="Saving…"
            hint="Puts the company on this plan. Its limits apply at once; Suspended and Closed stop it booking (from the next change)."
          >
            Save
          </SubmitButton>
          {state.success ? <span className="text-xs text-rail">{state.success}</span> : null}
        </>
      )}
    </ActionForm>
  );
}

/** One plan's name, price, what is included, limits and features. */
export function PlanForm({ p }: { p?: PlanDto }) {
  const num = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));
  return (
    <ActionForm action={savePlanAction}>
      {(state) => (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="block text-sm font-medium text-slate-700">
              Code
              <input
                name="code"
                required
                defaultValue={p?.code}
                readOnly={Boolean(p)}
                placeholder="e.g. GROWTH"
                className={inputClass}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
              Name
              <input name="name" required defaultValue={p?.name} className={inputClass} />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Order
              <input
                name="sortOrder"
                inputMode="numeric"
                defaultValue={num(p?.sortOrder ?? 0)}
                className={inputClass}
              />
            </label>
          </div>
          <label className="block text-sm font-medium text-slate-700">
            Description
            <input
              name="description"
              maxLength={300}
              defaultValue={p?.description ?? ''}
              className={inputClass}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-5">
            <label className="block text-sm font-medium text-slate-700">
              Monthly fee (₹)
              <input
                name="monthlyFee"
                inputMode="decimal"
                required
                defaultValue={p ? paiseToRupeesInput(p.monthlyFeePaise) : ''}
                className={inputClass}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Bilties included
              <input
                name="includedBilties"
                inputMode="numeric"
                required
                defaultValue={num(p?.includedBilties)}
                className={inputClass}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Each extra bilty (₹)
              <input
                name="extraBilty"
                inputMode="decimal"
                required
                defaultValue={p ? paiseToRupeesInput(p.extraBiltyPaise) : ''}
                className={inputClass}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Most branches
              <input
                name="maxBranches"
                inputMode="numeric"
                placeholder="No limit"
                defaultValue={num(p?.maxBranches)}
                className={inputClass}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Most logins
              <input
                name="maxUsers"
                inputMode="numeric"
                placeholder="No limit"
                defaultValue={num(p?.maxUsers)}
                className={inputClass}
              />
            </label>
          </div>
          <fieldset className="grid gap-1 sm:grid-cols-3">
            <legend className="mb-1 text-sm font-medium text-slate-700">Includes</legend>
            {PLAN_FEATURES.map((f) => (
              <label key={f} className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  name={`feature_${f}`}
                  defaultChecked={p?.features.includes(f) ?? false}
                  className="h-4 w-4"
                />
                {PLAN_FEATURE_LABELS[f]}
              </label>
            ))}
          </fieldset>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={p?.isActive ?? true}
              className="h-4 w-4"
            />
            Offered to companies
          </label>
          {Object.keys(state.fieldErrors ?? {}).length ? (
            <p className="text-sm text-red-600">{Object.values(state.fieldErrors ?? {})[0]}</p>
          ) : null}
          <SubmitButton
            pendingText="Saving…"
            hint="Saves the plan. Changed prices apply to the next monthly charge; changed limits apply at once to every company on it."
          >
            {p ? 'Save plan' : 'Add plan'}
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

/** A company's own web address (decision 0076). Empty clears it. */
export function DomainForm({ t }: { t: PlatformTenantDto }) {
  return (
    <ActionForm
      action={setDomainAction.bind(null, t.id)}
      className="flex flex-wrap items-end gap-2"
    >
      {(state) => (
        <>
          <label className="block text-xs font-medium text-slate-600">
            Own web address
            <input
              name="customDomain"
              defaultValue={t.customDomain ?? ''}
              placeholder="e.g. parcel.shahcargo.in"
              className={`${inputClass} mt-0.5`}
            />
          </label>
          <SubmitButton
            variant="secondary"
            pendingText="Saving…"
            hint="Sign-in, tracking and booking on this address belong to this company, and show its own name and logo if its plan includes own brand. Point the address at Railivo's server first."
          >
            Save address
          </SubmitButton>
          {state.success ? <span className="text-xs text-rail">{state.success}</span> : null}
        </>
      )}
    </ActionForm>
  );
}
