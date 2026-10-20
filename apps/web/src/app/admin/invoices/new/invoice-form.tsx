'use client';

import { type BillableBilty, formatInr, PAYMENT_TYPE_LABELS } from '@railivo/shared';
import Link from 'next/link';
import { useActionState } from 'react';
import { BiltyChecklist } from '@/components/action-forms';
import { FormAlert, SubmitButton, TextAreaField, TextField } from '@/components/form';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { createInvoiceAction } from '../actions';

export function InvoiceForm({
  branchId,
  partyId,
  from,
  to,
  bilties,
  credit,
}: {
  branchId: string;
  partyId: string;
  from: string;
  to: string;
  bilties: BillableBilty[];
  /** A credit customer's bill usually takes the whole period; anyone else ticks what they need. */
  credit: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(createInvoiceAction, {});
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const byId = new Map(bilties.map((b) => [b.id, b]));
  const total = bilties.reduce((s, b) => s + b.duePaise, 0);

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <input type="hidden" name="branchId" value={branchId} />
      <input type="hidden" name="partyId" value={partyId} />
      <input type="hidden" name="periodFrom" value={from} />
      <input type="hidden" name="periodTo" value={to} />
      <Card className="space-y-3 p-5">
        <FormAlert state={state} />
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Bilties not on a bill ({bilties.length} · {formatInr(total)} still due)
        </h2>
        <BiltyChecklist
          rows={bilties}
          defaultChecked={credit}
          render={(row) => {
            const b = byId.get(row.id) as BillableBilty;
            return (
              <span className="flex flex-wrap justify-between gap-x-4">
                <span>
                  <span className="font-mono text-xs font-semibold">{b.number}</span>{' '}
                  <span className="text-slate-600">
                    {new Date(`${b.biltyDate}T00:00:00`).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                    })}{' '}
                    · {b.route} · {b.packages} pkg · {PAYMENT_TYPE_LABELS[b.paymentType]}
                  </span>
                </span>
                <span className="text-right tabular-nums font-medium">
                  {formatInr(b.grandTotalPaise)}
                  <span
                    className={`block text-xs font-normal ${b.duePaise ? 'text-amber-700' : 'text-green-700'}`}
                  >
                    {b.duePaise ? `${formatInr(b.duePaise)} due` : 'Paid'}
                  </span>
                </span>
              </span>
            );
          }}
        />
        {state.fieldErrors?.biltyIds ? (
          <p className="text-sm text-red-600">{state.fieldErrors.biltyIds}</p>
        ) : null}
      </Card>
      <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <Card className="space-y-4 p-5">
          <TextField
            label="Bill date"
            name="invoiceDate"
            type="date"
            state={state}
            defaultValue={today}
            required
          />
          <TextField
            label="Payment due in (days)"
            name="dueInDays"
            inputMode="numeric"
            state={state}
            defaultValue={15}
            hint="Sets the due date printed on the bill; overdue bills are marked in red."
          />
          <TextAreaField label="Notes (printed)" name="notes" state={state} rows={2} />
          <div className="flex flex-col gap-2">
            <SubmitButton
              pendingText="Making the bill…"
              hint="Gives the bill the next number for this branch and year and marks the ticked bilties as billed, so they can't be billed twice. Bilties already paid show as paid on the bill."
            >
              Make bill
            </SubmitButton>
            <Link href="/admin/invoices" className={buttonClass('secondary')}>
              Cancel
            </Link>
          </div>
        </Card>
      </aside>
    </form>
  );
}
