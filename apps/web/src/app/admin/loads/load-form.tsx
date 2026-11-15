'use client';

import {
  type AgentDto,
  type BranchDto,
  type CustomFieldDto,
  type LeaseholderDto,
  LOAD_BOOKING_TYPE_LABELS,
  LOAD_BOOKING_TYPES,
  type LoadBookingType,
  type LoadDto,
  paiseToRupeesInput,
  type StationDto,
} from '@railivo/shared';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { CustomFieldsInput } from '@/components/custom-fields-input';
import { FormAlert, SelectField, SubmitButton, TextAreaField, TextField } from '@/components/form';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveLoadAction } from './actions';

export interface LoadFormProps {
  load?: LoadDto;
  branches: BranchDto[];
  stations: StationDto[];
  agents: AgentDto[];
  leaseholders: LeaseholderDto[];
  fields?: CustomFieldDto[];
}

export function LoadForm({
  load,
  branches,
  stations,
  agents,
  leaseholders,
  fields = [],
}: LoadFormProps) {
  const [state, action] = useActionState<FormState, FormData>(
    saveLoadAction.bind(null, load?.id ?? null),
    {},
  );
  const stationOptions = stations.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }));
  const agentOptions = agents.map((a) => ({
    value: a.id,
    label: `${a.name}${a.stations.length ? ` (${a.stations.map((s) => s.code).join(', ')})` : ''}`,
  }));
  // Once loaded, the loading station is fixed; train and paperwork can still be filled in.
  const started = load ? load.status !== 'OPEN' : false;
  const [booking, setBooking] = useState<LoadBookingType>(load?.bookingType ?? 'LEASE');

  return (
    <Card className="max-w-3xl p-6">
      <form action={action} className="space-y-6">
        <FormAlert state={state} />
        <section className="grid gap-5 sm:grid-cols-2">
          <h2 className="font-semibold text-slate-900 sm:col-span-2">Route</h2>
          {load ? (
            <div className="text-sm">
              <input type="hidden" name="branchId" value={load.branch.id} />
              <p className="font-medium text-slate-700">Branch</p>
              <p className="mt-1 text-slate-900">{load.branch.code}</p>
              <p className="mt-1 text-xs text-slate-500">The load number uses this branch.</p>
            </div>
          ) : (
            <SelectField
              label="Branch"
              name="branchId"
              state={state}
              required
              defaultValue={branches.length === 1 ? branches[0]?.id : ''}
              emptyLabel={branches.length === 1 ? undefined : 'Choose…'}
              options={branches.map((b) => ({ value: b.id, label: `${b.code} · ${b.name}` }))}
              hint="The load number uses this branch."
            />
          )}
          {booking === 'LEASE' ? null : <div className="hidden sm:block" />}
          {started && load ? (
            <div className="text-sm">
              <input type="hidden" name="originStationId" value={load.originStation.id} />
              <p className="font-medium text-slate-700">Loading station</p>
              <p className="mt-1 text-slate-900">
                {load.originStation.code} · {load.originStation.name}
              </p>
              <p className="mt-1 text-xs text-slate-500">Fixed once the load is loaded.</p>
            </div>
          ) : (
            <SelectField
              label="Loading station"
              name="originStationId"
              state={state}
              required
              defaultValue={load?.originStation.id}
              emptyLabel="Choose…"
              options={stationOptions}
              hint="Bilties booked from this station, or waiting at a hub that loads from it, can go on the load."
            />
          )}
          <SelectField
            label="Destination station"
            name="destinationStationId"
            state={state}
            defaultValue={load?.destinationStation?.id}
            emptyLabel="Several / not fixed"
            options={stationOptions}
            hint="Leave as several if the train drops parcels at more than one station."
          />
        </section>

        <section className="grid gap-5 sm:grid-cols-4">
          <h2 className="font-semibold text-slate-900 sm:col-span-4">Train</h2>
          <TextField
            label="Train number"
            name="trainNumber"
            state={state}
            defaultValue={load?.trainNumber}
            placeholder="22957"
            hint="Can be added after loading; needed before in transit."
          />
          <TextField
            label="Train name"
            name="trainName"
            state={state}
            defaultValue={load?.trainName}
          />
          <TextField
            label="Departure date"
            name="departureDate"
            type="date"
            state={state}
            defaultValue={load?.departureDate}
          />
          <TextField
            label="Expected arrival"
            name="expectedArrivalDate"
            type="date"
            state={state}
            defaultValue={load?.expectedArrivalDate}
            hint="Customers see it when tracking, until it arrives."
          />
        </section>

        <section className="grid gap-5 sm:grid-cols-2">
          <h2 className="font-semibold text-slate-900 sm:col-span-2">Who handles it</h2>
          <fieldset className="sm:col-span-2">
            <legend className="block text-sm font-medium text-slate-700">
              Train space booked by
            </legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {LOAD_BOOKING_TYPES.map((t) => (
                <label
                  key={t}
                  className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm font-medium ${
                    booking === t
                      ? 'border-ink bg-ink text-white'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="bookingType"
                    value={t}
                    checked={booking === t}
                    onChange={() => setBooking(t)}
                    className="sr-only"
                  />
                  {LOAD_BOOKING_TYPE_LABELS[t]}
                </label>
              ))}
            </div>
          </fieldset>
          {booking === 'LEASE' ? (
            <>
              <SelectField
                label="Leaseholder"
                name="leaseholderId"
                state={state}
                defaultValue={load?.leaseholder?.id}
                emptyLabel="None / not known"
                options={leaseholders.map((l) => ({ value: l.id, label: l.name }))}
              />
              <SelectField
                label="Lease"
                name="leaseId"
                hint="The leased space this load uses; it counts towards that lease's capacity on the departure date"
                state={state}
                defaultValue={load?.leaseId}
                emptyLabel="Not on a particular lease"
                options={leaseholders.flatMap((h) =>
                  h.leases.map((l) => ({
                    value: l.id,
                    label: `${h.name} · ${l.trainNumber}${l.compartment ? ` ${l.compartment}` : ''}${l.capacityKg ? ` · ${l.capacityKg} kg` : ''}`,
                  })),
                )}
              />
            </>
          ) : (
            <TextField
              label="Railway freight paid (₹)"
              name="railwayFreight"
              errorKey="railwayFreightPaise"
              inputMode="decimal"
              state={state}
              defaultValue={
                load?.railwayFreightPaise != null
                  ? paiseToRupeesInput(load.railwayFreightPaise)
                  : ''
              }
            />
          )}
          <div className="hidden sm:block" />
          <SelectField
            label="Agent at loading station"
            name="originAgentId"
            state={state}
            defaultValue={load?.originAgent?.id}
            emptyLabel="None"
            options={agentOptions}
          />
          <SelectField
            label="Agent at destination"
            name="destinationAgentId"
            state={state}
            defaultValue={load?.destinationAgent?.id}
            emptyLabel="None"
            options={agentOptions}
          />
        </section>

        <section className="grid gap-5 sm:grid-cols-3">
          <h2 className="font-semibold text-slate-900 sm:col-span-3">Railway paperwork</h2>
          <TextField
            label="PWB / RR number"
            name="pwbNumber"
            state={state}
            defaultValue={load?.pwbNumber}
          />
          {booking === 'LEASE' ? (
            <>
              <TextField
                label="MR number"
                name="mrNumber"
                state={state}
                defaultValue={load?.mrNumber}
              />
              <TextField
                label="MR amount (₹)"
                name="mrAmount"
                errorKey="mrAmountPaise"
                inputMode="decimal"
                state={state}
                defaultValue={
                  load?.mrAmountPaise != null ? paiseToRupeesInput(load.mrAmountPaise) : ''
                }
              />
            </>
          ) : null}
          <TextAreaField
            label="Notes"
            name="notes"
            state={state}
            defaultValue={load?.notes}
            className="sm:col-span-3"
          />
        </section>

        <CustomFieldsInput
          defs={fields}
          values={load?.customFields}
          scope={{
            origin: load?.originStation.code ?? null,
            destination: load?.destinationStation?.code ?? null,
            branch: load?.branch.code ?? null,
            train_number: load?.trainNumber ?? null,
          }}
          errors={state.fieldErrors}
        />
        <div className="flex gap-2">
          <SubmitButton>{load ? 'Save load' : 'Create load'}</SubmitButton>
          <Link
            href={load ? `/admin/loads/${load.id}` : '/admin/loads'}
            className={buttonClass('secondary')}
          >
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}
