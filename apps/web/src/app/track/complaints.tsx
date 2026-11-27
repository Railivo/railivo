'use client';

import {
  CLAIM_KIND_LABELS,
  CLAIM_KINDS,
  CLAIM_STATUS_LABELS,
  formatInr,
  type PublicClaimDto,
} from '@railivo/shared';
import { MessageSquareWarning } from 'lucide-react';
import { useActionState, useState } from 'react';
import { SubmitButton, TextAreaField, TextField } from '@/components/form';
import { Card } from '@/components/ui';
import { type ComplaintState, complaintAction } from './actions';

function day(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
  });
}

/** Complaints on this parcel, and raising one without logging in (decision 0063). */
export function Complaints({
  claims,
  lookup,
}: {
  claims: PublicClaimDto[];
  lookup: { number: string; mobile: string };
}) {
  const [state, action] = useActionState<ComplaintState, FormData>(
    complaintAction.bind(null, lookup),
    {},
  );
  const [open, setOpen] = useState(false);
  const all = state.claim ? [state.claim, ...claims] : claims;
  const hasOpen = all.some((c) => c.status === 'OPEN' || c.status === 'INVESTIGATING');

  return (
    <Card className="p-5">
      <h2 className="flex items-center gap-2 font-semibold text-ink">
        <MessageSquareWarning className="size-5 text-brand-700" aria-hidden />
        Complaints
      </h2>
      {all.length === 0 ? (
        <p className="mt-1 text-sm text-slate-600">
          Parcel damaged, short or missing? Tell us here and the office will look into it.
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {all.map((c) => (
            <li key={c.number} className="rounded-2xl bg-slate-50 px-4 py-3 text-sm">
              <p className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-ink">{c.number}</span>
                <span className="text-xs font-semibold text-brand-700">
                  {CLAIM_STATUS_LABELS[c.status]}
                </span>
              </p>
              <p className="mt-1 text-slate-700">
                {CLAIM_KIND_LABELS[c.kind]} · raised {day(c.createdAt)}
              </p>
              <p className="mt-1 text-slate-600">
                {c.message}
                {c.settledPaise != null ? ` ${formatInr(c.settledPaise)}.` : ''}
                {c.resolution ? ` ${c.resolution}` : ''}
              </p>
            </li>
          ))}
        </ul>
      )}
      {state.claim ? (
        <p role="status" className="mt-3 text-sm font-medium text-rail">
          Complaint {state.claim.number} raised. Keep this number; the office will call you.
        </p>
      ) : null}

      {!hasOpen && !open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-4 w-full rounded-full bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-soft hover:bg-brand-700"
        >
          Raise a complaint
        </button>
      ) : null}
      {open && !state.claim ? (
        <form action={action} className="mt-4 space-y-4">
          {state.error ? (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
              {state.error}
            </p>
          ) : null}
          <fieldset>
            <legend className="text-sm font-medium text-slate-700">What happened?</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {CLAIM_KINDS.map((k, i) => (
                <label
                  key={k}
                  className="flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50"
                >
                  <input type="radio" name="kind" value={k} defaultChecked={i === 0} />
                  {CLAIM_KIND_LABELS[k]}
                </label>
              ))}
            </div>
          </fieldset>
          <TextAreaField
            label="Tell us more"
            name="description"
            rows={3}
            required
            state={{ fieldErrors: state.fieldErrors }}
            placeholder="e.g. Two of the seven cartons arrived wet and torn."
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Your name"
              name="name"
              state={{ fieldErrors: state.fieldErrors }}
              hint="So the office knows whom to call back."
            />
            <TextField
              label="Amount you are claiming (₹)"
              name="claimed"
              errorKey="claimedPaise"
              inputMode="decimal"
              state={{ fieldErrors: state.fieldErrors }}
              hint="Optional."
            />
          </div>
          <SubmitButton
            pendingText="Sending…"
            hint="Sends the complaint to the office with this bilty. You get a complaint number, and its progress shows here when you track the parcel again."
          >
            Send complaint
          </SubmitButton>
        </form>
      ) : null}
    </Card>
  );
}
