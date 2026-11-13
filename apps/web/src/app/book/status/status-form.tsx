'use client';

import { REQUIREMENT_STATUS_LABELS } from '@railivo/shared';
import Link from 'next/link';
import { useActionState } from 'react';
import { FormAlert, SubmitButton, TextField } from '@/components/form';
import { Card } from '@/components/ui';
import { requestStatusAction, type StatusState } from '../actions';

export function StatusForm() {
  const [state, action] = useActionState<StatusState, FormData>(requestStatusAction, {});
  const r = state.result;
  return (
    <div className="space-y-6">
      <Card className="p-5">
        <form key={JSON.stringify(state.values)} action={action} className="space-y-4">
          <FormAlert state={state} />
          <TextField
            label="Request number"
            name="number"
            required
            defaultValue={state.values?.number}
            placeholder="NL/REQ/26-27/0001"
            state={state}
          />
          <TextField
            label="Your mobile"
            name="mobile"
            type="tel"
            inputMode="tel"
            required
            defaultValue={state.values?.mobile}
            state={state}
          />
          <SubmitButton pendingText="Checking…">Check</SubmitButton>
        </form>
      </Card>
      {r ? (
        <Card className="p-5" aria-live="polite">
          <p className="font-mono text-sm font-semibold text-slate-900">{r.number}</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{r.route}</p>
          <p className="mt-3 inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            {REQUIREMENT_STATUS_LABELS[r.status]}
          </p>
          <p className="mt-3 text-sm text-slate-700">{r.message}</p>
          {r.biltyNumber ? (
            <p className="mt-3 text-sm">
              Bilty <span className="font-mono font-semibold">{r.biltyNumber}</span>.{' '}
              <Link href="/track" className="font-medium text-brand-700 underline">
                Track it
              </Link>
            </p>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
