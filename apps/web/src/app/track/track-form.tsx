'use client';

import { useActionState } from 'react';
import { SubmitButton, TextField } from '@/components/form';
import { Card } from '@/components/ui';
import { type TrackState, trackAction } from './actions';
import { TrackingResult } from './tracking-result';

/** The lookup form; a shared link fills in the bilty number (decision 0062). */
export function TrackForm({ number }: { number?: string }) {
  const [state, action] = useActionState<TrackState, FormData>(trackAction, {});
  const r = state.result;

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <form key={JSON.stringify(state.values)} action={action} className="space-y-4">
          {state.error ? (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
              {state.error}
            </p>
          ) : null}
          <TextField
            label="Bilty / LR number"
            name="number"
            defaultValue={state.values?.number ?? number}
            required
            placeholder="NL/RJT/RAIL/26-27/0001"
            state={{ fieldErrors: state.fieldErrors }}
          />
          <TextField
            label="Sender's or receiver's mobile"
            name="mobile"
            defaultValue={state.values?.mobile}
            type="tel"
            inputMode="tel"
            required
            placeholder="98765 43210"
            state={{ fieldErrors: state.fieldErrors }}
            hint="The mobile number written on the bilty."
          />
          <SubmitButton pendingText="Looking up…">Track</SubmitButton>
        </form>
      </Card>

      {r && state.values ? <TrackingResult r={r} lookup={state.values} /> : null}
    </div>
  );
}
