'use client';

import { calculateNoteTax, formatInr, NOTE_KIND_LABELS, type NoteKind } from '@railivo/shared';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import { WithHint } from '@/components/hint';
import { buttonClass, Card } from '@/components/ui';
import { readRupees } from '@/lib/amounts';
import type { FormState } from '@/lib/forms';
import { cancelNoteAction, createNoteAction } from './actions';

const input =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

const KIND_HINTS: Record<NoteKind, string> = {
  CREDIT:
    'Lowers what the customer owes on this bilty, e.g. overcharged, a discount agreed later, or short delivery.',
  DEBIT:
    'Raises what the customer owes on this bilty, e.g. undercharged, or demurrage and other charges after booking.',
};

export function NoteForm({
  bilty,
}: {
  bilty: {
    id: string;
    biltyDate: string;
    gstRateBps: number;
    supplierStateCode: string;
    placeOfSupply: string;
    /** The most a credit note can be, with GST. */
    maxCreditPaise: number;
  };
}) {
  const [state, action] = useActionState<FormState, FormData>(createNoteAction, {});
  const errors = state.fieldErrors ?? {};
  const [kind, setKind] = useState<NoteKind>('CREDIT');
  const [amount, setAmount] = useState('');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const read = readRupees(amount);
  const tax =
    read.paise && !read.error
      ? calculateNoteTax({
          taxablePaise: read.paise,
          gstRateBps: bilty.gstRateBps,
          supplierStateCode: bilty.supplierStateCode,
          placeOfSupply: bilty.placeOfSupply,
        })
      : null;
  const tooMuch = kind === 'CREDIT' && tax != null && tax.totalPaise > bilty.maxCreditPaise;

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <input type="hidden" name="biltyId" value={bilty.id} />
      <input type="hidden" name="kind" value={kind} />
      <Card className="space-y-4 p-5">
        <FormAlert state={state} />
        <fieldset>
          <legend className="text-sm font-medium text-slate-700">Type of note</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {(['CREDIT', 'DEBIT'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                aria-pressed={kind === k}
                className={`rounded-xl border p-3 text-left text-sm ${
                  kind === k
                    ? 'border-brand-600 bg-brand-50 text-brand-800'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <span className="font-semibold">{NOTE_KIND_LABELS[k]}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{KIND_HINTS[k]}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Amount before GST (₹)
            <input
              name="amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className={input}
            />
            {errors.taxablePaise || read.error ? (
              <span className="mt-1 block text-sm text-red-600">
                {errors.taxablePaise ?? read.error}
              </span>
            ) : null}
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Note date
            <input
              name="noteDate"
              type="date"
              defaultValue={today}
              min={bilty.biltyDate}
              required
              className={input}
            />
          </label>
        </div>
        <label className="block text-sm font-medium text-slate-700">
          Reason (printed on the note)
          <textarea
            name="reason"
            rows={2}
            required
            maxLength={300}
            placeholder={
              kind === 'CREDIT'
                ? 'e.g. Rate agreed at ₹14/kg, billed at ₹16/kg'
                : 'e.g. Demurrage, 2 days at the station'
            }
            className={input}
          />
          {errors.reason ? (
            <span className="mt-1 block text-sm text-red-600">{errors.reason}</span>
          ) : null}
        </label>
      </Card>
      <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <Card className="space-y-2 p-5 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {NOTE_KIND_LABELS[kind]}
          </p>
          <Line label="Amount" paise={tax?.taxablePaise} />
          {tax?.igstPaise ? <Line label="IGST" paise={tax.igstPaise} /> : null}
          {tax?.cgstPaise ? <Line label="CGST" paise={tax.cgstPaise} /> : null}
          {tax?.sgstPaise ? <Line label="SGST" paise={tax.sgstPaise} /> : null}
          {tax?.utgstPaise ? <Line label="UTGST" paise={tax.utgstPaise} /> : null}
          <div className="flex justify-between border-t border-slate-200 pt-2 font-bold">
            <span>{kind === 'CREDIT' ? 'Customer owes less' : 'Customer owes more'}</span>
            <span className="tabular-nums">{tax ? formatInr(tax.totalPaise) : '–'}</span>
          </div>
          <p className="text-xs text-slate-500">
            GST at the bilty’s rate and place of supply. A CA should confirm the GST treatment.
          </p>
          {tooMuch ? (
            <p className="text-sm text-red-700">
              At most {formatInr(bilty.maxCreditPaise)} with GST can be credited on this bilty.
            </p>
          ) : null}
        </Card>
        <div className="flex flex-col gap-2">
          <SubmitButton
            pendingText="Making the note…"
            hint="Gives the note the next number for this branch and year, and changes what is still to be paid on the bilty (and its bill). The bilty itself is not changed."
          >
            Make {NOTE_KIND_LABELS[kind].toLowerCase()}
          </SubmitButton>
          <Link href={`/admin/bilties/${bilty.id}`} className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </aside>
    </form>
  );
}

function Line({ label, paise }: { label: string; paise: number | undefined }) {
  return (
    <div className="flex justify-between">
      <span className="text-slate-600">{label}</span>
      <span className="tabular-nums">{paise != null ? formatInr(paise) : '–'}</span>
    </div>
  );
}

export function CancelNoteForm({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<FormState, FormData>(cancelNoteAction.bind(null, id), {});
  if (!open) {
    return (
      <WithHint hint="Undoes what the note did to the bilty's balance. The number stays, marked cancelled.">
        <button type="button" onClick={() => setOpen(true)} className={buttonClass('danger')}>
          Cancel note
        </button>
      </WithHint>
    );
  }
  return (
    <form action={action} className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3">
      <FormAlert state={state} />
      <label className="block text-sm font-medium text-red-900">
        Why is this note being cancelled?
        <input name="reason" required className={input} />
      </label>
      <div className="flex gap-2">
        <SubmitButton variant="danger" pendingText="Cancelling…">
          Cancel this note
        </SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className={buttonClass('secondary')}>
          Keep it
        </button>
      </div>
    </form>
  );
}
