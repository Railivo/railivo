'use client';

import { paiseToRupeesInput, type RateDto, type StationRef } from '@railivo/shared';
import Link from 'next/link';
import { useActionState } from 'react';
import { CheckboxField, FormAlert, SelectField, SubmitButton, TextField } from '@/components/form';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveRateAction } from './actions';

function rupees(paise: number | null | undefined) {
  return paise == null ? undefined : paiseToRupeesInput(paise);
}

export function RateForm({
  rate,
  stations,
  defaultOriginId,
  defaultDestinationId,
}: {
  rate?: RateDto;
  stations: StationRef[];
  defaultOriginId?: string;
  defaultDestinationId?: string;
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveRateAction.bind(null, rate?.id ?? null),
    {},
  );
  const options = stations.map((s) => ({
    value: s.id,
    label: `${s.code} · ${s.name}${s.city !== s.name ? `, ${s.city}` : ''}`,
  }));

  return (
    <Card className="max-w-2xl p-6">
      <form action={action} className="space-y-5">
        <FormAlert state={state} />
        <div className="grid gap-5 sm:grid-cols-2">
          <SelectField
            label="From station"
            name="originStationId"
            state={state}
            defaultValue={rate?.origin.id ?? defaultOriginId}
            emptyLabel="Choose…"
            options={options}
            required
          />
          <SelectField
            label="To station"
            name="destinationStationId"
            state={state}
            defaultValue={rate?.destination.id ?? defaultDestinationId}
            emptyLabel="Choose…"
            options={options}
            required
          />
          <TextField
            label="Rate per kg (₹)"
            name="ratePerKg"
            errorKey="ratePerKgPaise"
            inputMode="decimal"
            state={state}
            defaultValue={rupees(rate?.ratePerKgPaise)}
            placeholder="e.g. 17"
            hint="Station-to-station delivery."
            required
          />
          <TextField
            label="Minimum charge (₹)"
            name="minCharge"
            errorKey="minChargePaise"
            inputMode="decimal"
            state={state}
            defaultValue={rupees(rate?.minChargePaise)}
            hint="Optional. Freight is never less than this."
          />
          <TextField
            label="Cost per kg (₹)"
            name="costPerKg"
            errorKey="costPerKgPaise"
            inputMode="decimal"
            state={state}
            defaultValue={rupees(rate?.costPerKgPaise)}
            hint="Optional. What you pay the agent, for margin reports."
          />
        </div>
        <CheckboxField
          label="Active"
          name="isActive"
          defaultChecked={rate?.isActive ?? true}
          hint="Inactive rates aren't used for new bilties."
        />
        <div className="flex gap-2">
          <SubmitButton>{rate ? 'Save rate' : 'Add rate'}</SubmitButton>
          <Link href="/admin/rates" className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}
