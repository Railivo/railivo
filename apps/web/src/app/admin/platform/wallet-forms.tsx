'use client';

import { PAYMENT_MODE_LABELS, PAYMENT_MODES } from '@railivo/shared';
import { useState } from 'react';
import { ActionForm, ConfirmSubmit, inputClass } from '@/components/action-forms';
import { SubmitButton } from '@/components/form';
import {
  cancelInvoiceAction,
  cancelTenantEntryAction,
  chargeMonthAction,
  tenantCreditAction,
  tenantEntryAction,
} from './wallet-actions';

/** Money in, money back, or a correction to a company's wallet (decision 0073). */
export function TenantEntryForm({ tenantId, today }: { tenantId: string; today: string }) {
  const [kind, setKind] = useState<'TOPUP' | 'REFUND' | 'ADJUSTMENT'>('TOPUP');
  return (
    <ActionForm action={tenantEntryAction.bind(null, tenantId)}>
      {(state) => (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="block text-sm font-medium text-slate-700">
              What
              <select
                name="kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as typeof kind)}
                className={inputClass}
              >
                <option value="TOPUP">Money paid in</option>
                <option value="REFUND">Money given back</option>
                <option value="ADJUSTMENT">Correction</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Amount (₹)
              <input name="amount" inputMode="decimal" required className={inputClass} />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Date
              <input
                name="entryDate"
                type="date"
                required
                defaultValue={today}
                className={inputClass}
              />
            </label>
            {kind === 'ADJUSTMENT' ? (
              <label className="block text-sm font-medium text-slate-700">
                Direction
                <select name="direction" defaultValue="charge" className={inputClass}>
                  <option value="charge">Charge them</option>
                  <option value="credit">Credit them</option>
                </select>
              </label>
            ) : (
              <label className="block text-sm font-medium text-slate-700">
                How
                <select name="mode" defaultValue="UPI" className={inputClass}>
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_MODE_LABELS[m]}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              Reference
              <input
                name="reference"
                maxLength={80}
                placeholder="UTR, cheque no."
                className={inputClass}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              {kind === 'ADJUSTMENT' ? 'Why' : 'Note (optional)'}
              <input
                name="note"
                maxLength={300}
                required={kind === 'ADJUSTMENT'}
                className={inputClass}
              />
            </label>
          </div>
          {state.fieldErrors?.amountPaise ? (
            <p className="text-sm text-red-600">{state.fieldErrors.amountPaise}</p>
          ) : null}
          <SubmitButton
            pendingText="Saving…"
            hint="Money paid in adds to their wallet; money given back takes from it (never below zero); a correction charges or credits them with a reason. All are audited."
          >
            Save
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function TenantCreditForm({ tenantId, current }: { tenantId: string; current: string }) {
  return (
    <ActionForm
      action={tenantCreditAction.bind(null, tenantId)}
      className="flex flex-wrap items-end gap-2"
    >
      {() => (
        <>
          <label className="block text-sm font-medium text-slate-700">
            Credit allowed (₹)
            <input
              name="credit"
              inputMode="decimal"
              defaultValue={current}
              placeholder="None"
              className={`${inputClass} max-w-40`}
            />
          </label>
          <SubmitButton
            variant="secondary"
            pendingText="Saving…"
            hint="How far below zero their wallet may go before they show as Payment due. Leave empty to allow none."
          >
            Save credit
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function CancelTenantEntryForm({ tenantId, id }: { tenantId: string; id: string }) {
  return (
    <ActionForm action={cancelTenantEntryAction.bind(null, tenantId, id)} className="flex gap-2">
      {() => (
        <>
          <input
            name="reason"
            required
            minLength={3}
            maxLength={300}
            placeholder="Why cancel?"
            aria-label="Reason for cancelling"
            className={`${inputClass} mt-0`}
          />
          <ConfirmSubmit
            variant="danger"
            confirm="Cancel this entry? Its amount comes off the wallet again. A cancelled monthly charge is waived."
            hint="Undoes a mistaken entry, or waives a monthly charge. It stays on record."
          >
            Cancel
          </ConfirmSubmit>
        </>
      )}
    </ActionForm>
  );
}

/** Charges a month now rather than waiting for the automatic charge on the 1st. */
export function ChargeMonthForm({ lastMonth }: { lastMonth: string }) {
  return (
    <ActionForm action={chargeMonthAction} className="flex flex-wrap items-end gap-2">
      {(state) => (
        <>
          <label className="block text-sm font-medium text-slate-700">
            Charge the month
            <input
              name="month"
              type="month"
              required
              defaultValue={lastMonth}
              max={lastMonth}
              className={`${inputClass} max-w-44`}
            />
          </label>
          <SubmitButton
            variant="secondary"
            pendingText="Charging…"
            hint="Charges every active company its plan fee and extra bilties for that month, from its wallet. It happens on its own early on the 1st; each month is only ever charged once, so this is safe to repeat."
          >
            Charge now
          </SubmitButton>
          {state.success ? <span className="text-sm text-rail">{state.success}</span> : null}
        </>
      )}
    </ActionForm>
  );
}

export function CancelInvoiceForm({ tenantId, id }: { tenantId: string; id: string }) {
  return (
    <ActionForm action={cancelInvoiceAction.bind(null, tenantId, id)} className="flex gap-2">
      {() => (
        <>
          <input
            name="reason"
            required
            minLength={3}
            maxLength={300}
            placeholder="Why cancel?"
            aria-label="Reason for cancelling the invoice"
            className={`${inputClass} mt-0`}
          />
          <ConfirmSubmit
            variant="danger"
            confirm="Cancel this invoice? Its charges come off the wallet, and the month can be charged again."
            hint="Waives or redoes a month: the invoice stays on record as cancelled, its fee, extra bilties and GST come off the wallet."
          >
            Cancel invoice
          </ConfirmSubmit>
        </>
      )}
    </ActionForm>
  );
}
