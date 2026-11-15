'use client';

import { CLAIM_KIND_LABELS, CLAIM_KINDS } from '@railivo/shared';
import { useActionState } from 'react';
import { FormAlert, SelectField, SubmitButton, TextAreaField, TextField } from '@/components/form';
import type { FormState } from '@/lib/forms';
import { portalClaimAction } from './actions';

/** "Report a problem" on a shipment: damage, shortage or loss. */
export function PortalClaimForm({ biltyId }: { biltyId: string }) {
  const [state, action] = useActionState<FormState, FormData>(portalClaimAction, {});
  return (
    <form action={action} className="space-y-4">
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
        label="Tell us more"
        name="description"
        rows={3}
        state={state}
        placeholder="Which packages, what you found, and whether it was noted at delivery"
      />
      <TextField
        label="Amount you claim (₹)"
        name="claimed"
        errorKey="claimedPaise"
        inputMode="decimal"
        hint="Optional"
        state={state}
      />
      <SubmitButton
        pendingText="Sending…"
        hint="Sends your claim to our office. Next you can add photos, and follow it under Claims."
      >
        Send claim
      </SubmitButton>
    </form>
  );
}
