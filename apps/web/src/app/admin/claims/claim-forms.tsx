'use client';

import { CLAIM_KIND_LABELS, CLAIM_KINDS } from '@railivo/shared';
import { useActionState } from 'react';
import { FormAlert, SelectField, SubmitButton, TextAreaField, TextField } from '@/components/form';
import { Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import {
  investigateClaimAction,
  raiseClaimAction,
  rejectClaimAction,
  settleClaimAction,
} from './actions';

/** The office raises a claim on a bilty for the customer. */
export function RaiseClaimForm({ biltyId }: { biltyId: string }) {
  const [state, action] = useActionState<FormState, FormData>(raiseClaimAction, {});
  return (
    <Card className="max-w-2xl p-6">
      <form action={action} className="space-y-5">
        <FormAlert state={state} />
        <input type="hidden" name="biltyId" value={biltyId} />
        <SelectField
          label="What happened"
          name="kind"
          state={state}
          emptyLabel="Choose…"
          options={CLAIM_KINDS.map((k) => ({ value: k, label: CLAIM_KIND_LABELS[k] }))}
        />
        <TextAreaField
          label="Details"
          name="description"
          rows={4}
          state={state}
          placeholder="e.g. 2 of 6 cartons arrived crushed; the receiver noted it on the delivery slip"
        />
        <TextField
          label="Customer asks for (₹)"
          name="claimed"
          errorKey="claimedPaise"
          inputMode="decimal"
          hint="Leave empty if they haven't said"
          state={state}
        />
        <SubmitButton
          pendingText="Raising…"
          hint="Records the claim as Open against this bilty. It shows in the Claims list and in the customer's portal."
        >
          Raise claim
        </SubmitButton>
      </form>
    </Card>
  );
}

export function InvestigateForm({ id }: { id: string }) {
  const [state, action] = useActionState<FormState, FormData>(
    investigateClaimAction.bind(null, id),
    {},
  );
  return (
    <Card className="p-5">
      <form action={action} className="space-y-3">
        <h2 className="font-semibold text-slate-900">Look into it</h2>
        <FormAlert state={state} />
        <TextAreaField
          label="Office note"
          name="note"
          rows={2}
          state={state}
          placeholder="e.g. Asked the Howrah agent for photos"
        />
        <SubmitButton
          variant="secondary"
          pendingText="Saving…"
          hint="Marks it Being looked into, so the customer knows someone has it. The note stays inside the office."
        >
          Start looking into it
        </SubmitButton>
      </form>
    </Card>
  );
}

export function SettleForm({ id, claimedRupees }: { id: string; claimedRupees: string }) {
  const [state, action] = useActionState<FormState, FormData>(settleClaimAction.bind(null, id), {});
  return (
    <Card className="p-5">
      <form action={action} className="space-y-3">
        <h2 className="font-semibold text-slate-900">Settle</h2>
        <FormAlert state={state} />
        <TextField
          label="Amount paid or credited (₹)"
          name="settled"
          errorKey="settledPaise"
          inputMode="decimal"
          state={state}
          defaultValue={claimedRupees}
        />
        <TextAreaField
          label="How"
          name="note"
          rows={2}
          state={state}
          placeholder="e.g. Two cartons damaged in transit"
        />
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            name="creditNote"
            defaultChecked
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
          />
          <span>
            Issue a credit note for this amount
            <span className="block text-xs text-slate-500">
              The amount includes GST. It comes off what the customer owes on this bilty. Untick if
              it is paid another way, such as by an insurer.
            </span>
          </span>
        </label>
        <SubmitButton
          pendingText="Settling…"
          hint="Closes the claim as Settled with this amount. The customer sees the amount and how, and gets a message if messages are on. When ticked, a credit note for the amount (GST included) is issued on the bilty in the same step and posted to the accounts."
        >
          Settle claim
        </SubmitButton>
      </form>
    </Card>
  );
}

export function RejectForm({ id }: { id: string }) {
  const [state, action] = useActionState<FormState, FormData>(rejectClaimAction.bind(null, id), {});
  return (
    <Card className="p-5">
      <form action={action} className="space-y-3">
        <h2 className="font-semibold text-slate-900">Reject</h2>
        <FormAlert state={state} />
        <TextAreaField
          label="Why"
          name="reason"
          rows={2}
          state={state}
          placeholder="e.g. Delivered complete and signed for without remarks"
        />
        <SubmitButton
          variant="secondary"
          pendingText="Rejecting…"
          hint="Closes the claim as Rejected. The customer sees your reason in their portal, and gets a message if messages are on."
        >
          Reject claim
        </SubmitButton>
      </form>
    </Card>
  );
}
