'use client';

import { SHIPMENT_STATUS_LABELS } from '@railivo/shared';
import { useActionState } from 'react';
import { SubmitButton, TextField } from '@/components/form';
import { Card } from '@/components/ui';
import { type TrackState, trackAction } from './actions';

function when(iso: string) {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function TrackForm() {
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
            defaultValue={state.values?.number}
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

      {r ? (
        <Card className="p-5" aria-live="polite">
          <p className="font-mono text-sm font-semibold text-slate-900">{r.number}</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">
            {r.from} → {r.to}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            {r.packages} {r.packages === 1 ? 'package' : 'packages'} · booked{' '}
            {new Date(`${r.biltyDate}T00:00:00`).toLocaleDateString('en-IN', {
              dateStyle: 'medium',
            })}
            {r.trainNumber ? ` · Train ${r.trainNumber}` : ''}
          </p>
          {r.expectedArrival ? (
            <p className="mt-1 text-sm font-medium text-slate-800">
              Expected at {r.to} by{' '}
              {new Date(`${r.expectedArrival}T00:00:00`).toLocaleDateString('en-IN', {
                dateStyle: 'medium',
              })}
            </p>
          ) : null}
          <p className="mt-4 inline-flex rounded bg-brand-50 px-2.5 py-1 text-sm font-semibold text-brand-700">
            {SHIPMENT_STATUS_LABELS[r.status]}
          </p>
          <ol className="mt-4 space-y-3 border-l-2 border-slate-200 pl-4">
            {[...r.timeline].reverse().map((t) => (
              <li key={`${t.status}-${t.at}`} className="text-sm">
                <p className="font-medium text-slate-900">{SHIPMENT_STATUS_LABELS[t.status]}</p>
                <p className="text-xs text-slate-500">{when(t.at)}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-slate-500">
            Questions? Call {r.company.name}
            {r.company.phone ? (
              <>
                {' '}
                on{' '}
                <a href={`tel:${r.company.phone}`} className="font-medium text-brand-700">
                  {r.company.phone}
                </a>
              </>
            ) : null}
            .
          </p>
        </Card>
      ) : null}
    </div>
  );
}
