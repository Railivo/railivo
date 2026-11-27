'use client';

import {
  COMMISSION_EARNER_LABELS,
  type CommissionsToPayDto,
  formatInr,
  PAYMENT_MODE_LABELS,
  PAYMENT_MODES,
} from '@railivo/shared';
import { ActionForm, BiltyChecklist, ConfirmSubmit, inputClass } from '@/components/action-forms';
import { SubmitButton } from '@/components/form';
import { formatDateTime } from '@/lib/dates';
import { cancelCommissionPaymentAction, payCommissionsAction } from './actions';

type Payee = CommissionsToPayDto['payees'][number];

/** Tick the commissions this pays, then how and when it was paid (decision 0065). */
export function PayForm({ p, today }: { p: Payee; today: string }) {
  const rows = p.commissions.map((c) => ({ ...c, number: c.biltyNumber }));
  return (
    <ActionForm action={payCommissionsAction.bind(null, { payee: p.payee, payeeId: p.payeeId })}>
      {() => (
        <>
          <BiltyChecklist
            rows={rows}
            defaultChecked
            render={(row) => {
              const c = rows.find((r) => r.id === row.id) as (typeof rows)[number];
              return (
                <span className="flex flex-wrap justify-between gap-x-4">
                  <span>
                    <span className="font-mono text-xs font-semibold">{c.biltyNumber}</span>{' '}
                    <span className="text-slate-600">
                      {formatDateTime(c.earnedAt)} · {COMMISSION_EARNER_LABELS[c.earner]} ·{' '}
                      {c.rateText}
                    </span>
                  </span>
                  <span className="tabular-nums">{formatInr(c.amountPaise)}</span>
                </span>
              );
            }}
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-sm font-medium text-slate-700">
              Paid on
              <input
                name="paidOn"
                type="date"
                required
                defaultValue={today}
                className={inputClass}
              />
            </label>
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
            <label className="block text-sm font-medium text-slate-700">
              Reference
              <input
                name="reference"
                maxLength={80}
                placeholder="UTR, cheque no."
                className={inputClass}
              />
            </label>
          </div>
          <label className="block text-sm font-medium text-slate-700">
            Note (optional)
            <input name="note" maxLength={300} className={inputClass} />
          </label>
          <SubmitButton
            pendingText="Saving…"
            hint="Records that you paid the ticked commissions in full; the amount is what they add up to. It is posted to the accounts book (cash or bank) and the agent sees them as paid."
          >
            Record payment
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function CancelPaymentForm({ id }: { id: string }) {
  return (
    <ActionForm action={cancelCommissionPaymentAction.bind(null, id)} className="flex gap-2">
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
            confirm="Cancel this payment? Its commissions become unpaid again."
            hint="Undoes the payment: its commissions are unpaid again and the voucher is reversed in the accounts."
          >
            Cancel
          </ConfirmSubmit>
        </>
      )}
    </ActionForm>
  );
}
