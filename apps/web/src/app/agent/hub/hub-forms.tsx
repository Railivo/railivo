'use client';

import {
  type DispatchItemDto,
  LOAD_BOOKING_TYPE_LABELS,
  LOAD_BOOKING_TYPES,
  type StationRef,
} from '@railivo/shared';
import { useActionState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import type { FormState } from '@/lib/forms';
import { agentHubLoadAction, agentReceiveAtHubAction } from './actions';

const inputClass =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm shadow-soft';

/** Big tick boxes for a phone. */
function Ticks({ items, defaultChecked }: { items: DispatchItemDto[]; defaultChecked: boolean }) {
  return (
    <fieldset className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
      <legend className="sr-only">Bilties</legend>
      {items.map((i) => (
        <label key={i.biltyId} className="flex items-start gap-3 px-3 py-3 text-sm">
          <input
            type="checkbox"
            name="biltyId"
            value={i.biltyId}
            defaultChecked={defaultChecked}
            className="mt-0.5 h-5 w-5"
          />
          <span>
            <span className="block font-mono text-xs font-semibold">{i.number}</span>
            {i.originCode ?? '?'} → {i.destinationCode ?? i.destination} · {i.packages} pkg
            <span className="block text-xs text-slate-500">{i.consigneeName}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function ReceiveAtHub({
  dispatchId,
  items,
}: {
  dispatchId: string;
  items: DispatchItemDto[];
}) {
  const [state, action] = useActionState<FormState, FormData>(
    agentReceiveAtHubAction.bind(null, dispatchId),
    {},
  );
  return (
    <form action={action} className="space-y-3">
      <FormAlert state={state} />
      <Ticks items={items} defaultChecked />
      <label className="block text-sm font-medium text-slate-700">
        Note (optional)
        <input
          name="note"
          maxLength={500}
          placeholder="e.g. 1 box damaged"
          className={inputClass}
        />
      </label>
      <SubmitButton
        pendingText="Saving…"
        hint="Tick only what reached you. Anything not ticked stays on the way, and the office can follow it up."
      >
        Mark ticked as received
      </SubmitButton>
    </form>
  );
}

export function MakeHubLoad({
  hubId,
  stations,
  items,
}: {
  hubId: string;
  stations: StationRef[];
  items: DispatchItemDto[];
}) {
  const [state, action] = useActionState<FormState, FormData>(
    agentHubLoadAction.bind(null, hubId),
    {},
  );
  const errors = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-3">
      <FormAlert state={state} />
      <Ticks items={items} defaultChecked={false} />
      {errors.biltyIds ? <p className="text-sm text-red-600">{errors.biltyIds}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">
          Loading at
          <select name="originStationId" className={inputClass} defaultValue={stations[0]?.id}>
            {stations.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Train number
          <input
            name="trainNumber"
            inputMode="numeric"
            placeholder="If known, e.g. 22957"
            className={inputClass}
          />
          {errors.trainNumber ? (
            <span className="mt-1 block text-sm text-red-600">{errors.trainNumber}</span>
          ) : null}
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Booked by
          <select name="bookingType" className={inputClass} defaultValue="LEASE">
            {LOAD_BOOKING_TYPES.map((t) => (
              <option key={t} value={t}>
                {LOAD_BOOKING_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          PWB / RR number
          <input name="pwbNumber" maxLength={40} className={inputClass} />
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Note (optional)
        <input name="notes" maxLength={500} className={inputClass} />
      </label>
      <SubmitButton
        pendingText="Making the load…"
        hint="Makes one load for the train you are putting these parcels on. Then open it and press Mark loaded once they are in the train."
      >
        Make load with ticked bilties
      </SubmitButton>
    </form>
  );
}
