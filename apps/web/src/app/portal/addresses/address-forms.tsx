'use client';

import { useActionState, useTransition } from 'react';
import { FormAlert, SubmitButton, TextAreaField, TextField } from '@/components/form';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { addAddressAction, removeAddressAction } from './actions';

export function AddAddressForm() {
  const [state, action] = useActionState<FormState, FormData>(addAddressAction, {});
  return (
    <Card className="p-5">
      <h2 className="mb-4 font-semibold text-ink">Add a place</h2>
      <form action={action} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <FormAlert state={state} />
        </div>
        <TextField
          label="Name"
          name="label"
          required
          placeholder="e.g. Rajkot godown"
          state={state}
        />
        <TextField
          label="Pincode"
          name="pincode"
          inputMode="numeric"
          autoComplete="postal-code"
          required
          state={state}
        />
        <div className="sm:col-span-2">
          <TextAreaField label="Address" name="address" rows={2} state={state} />
        </div>
        <TextField label="Contact there (optional)" name="contactName" state={state} />
        <TextField
          label="Their mobile (optional)"
          name="contactMobile"
          type="tel"
          inputMode="tel"
          state={state}
        />
        <div className="sm:col-span-2">
          <SubmitButton
            pendingText="Saving…"
            hint="Keeps this place so you can pick it when you book a pickup, instead of typing the address again."
          >
            Save place
          </SubmitButton>
        </div>
      </form>
    </Card>
  );
}

export function RemoveAddressButton({ id, label }: { id: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(async () => void (await removeAddressAction(id)))}
      className={buttonClass('secondary')}
      aria-label={`Remove ${label}`}
      title="Removes it from your saved places. Bookings that used it keep their address."
    >
      {pending ? 'Removing…' : 'Remove'}
    </button>
  );
}
