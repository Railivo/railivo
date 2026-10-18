'use client';

import { type LeaseDto, paiseToRupeesInput, type StationRef } from '@railivo/shared';
import Link from 'next/link';
import { useActionState } from 'react';
import { FormAlert, SelectField, SubmitButton, TextAreaField, TextField } from '@/components/form';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveLeaseAction } from './actions';

export function LeaseForm({
  leaseholderId,
  lease,
  stations,
}: {
  leaseholderId: string;
  lease?: LeaseDto;
  stations: StationRef[];
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveLeaseAction.bind(null, leaseholderId, lease?.id ?? null),
    {},
  );
  const stationOptions = stations.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }));

  return (
    <Card className="max-w-3xl p-6">
      <form action={action} className="space-y-5">
        <FormAlert state={state} />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Train number"
            name="trainNumber"
            state={state}
            defaultValue={lease?.trainNumber}
            placeholder="e.g. 22957"
            required
          />
          <TextField
            label="Train name"
            name="trainName"
            state={state}
            defaultValue={lease?.trainName}
            placeholder="e.g. Somnath Express"
          />
          <SelectField
            label="From station"
            name="fromStationId"
            state={state}
            defaultValue={lease?.fromStation?.id}
            emptyLabel="Not set"
            options={stationOptions}
          />
          <SelectField
            label="To station"
            name="toStationId"
            state={state}
            defaultValue={lease?.toStation?.id}
            emptyLabel="Not set"
            options={stationOptions}
          />
          <TextField
            label="Compartment"
            name="compartment"
            state={state}
            defaultValue={lease?.compartment}
            placeholder="e.g. SLR, VP"
          />
          <TextField
            label="Capacity (kg)"
            name="capacityKg"
            inputMode="numeric"
            state={state}
            defaultValue={lease?.capacityKg}
          />
          <TextField
            label="Lease amount (₹)"
            name="leaseAmount"
            errorKey="leaseAmountPaise"
            inputMode="decimal"
            state={state}
            defaultValue={
              lease?.leaseAmountPaise == null
                ? undefined
                : paiseToRupeesInput(lease.leaseAmountPaise)
            }
            hint="As seen on IREPS, if known."
          />
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Valid from"
              name="validFrom"
              type="date"
              state={state}
              defaultValue={lease?.validFrom}
            />
            <TextField
              label="Valid to"
              name="validTo"
              type="date"
              state={state}
              defaultValue={lease?.validTo}
            />
          </div>
        </div>
        <TextAreaField label="Notes" name="notes" state={state} defaultValue={lease?.notes} />
        <div className="flex gap-2">
          <SubmitButton>{lease ? 'Save lease' : 'Add lease'}</SubmitButton>
          <Link href={`/admin/leaseholders/${leaseholderId}`} className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}
