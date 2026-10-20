'use client';

import type { CustomFieldDto, StationDto } from '@railivo/shared';
import Link from 'next/link';
import { useActionState } from 'react';
import { CustomFieldsInput } from '@/components/custom-fields-input';
import { CheckboxField, FormAlert, SubmitButton, TextField } from '@/components/form';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveStationAction } from './actions';

export function StationForm({
  station,
  fields = [],
}: {
  station?: StationDto;
  fields?: CustomFieldDto[];
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveStationAction.bind(null, station?.id ?? null),
    {},
  );

  return (
    <Card className="max-w-2xl p-6">
      <form action={action} className="space-y-5">
        <FormAlert state={state} />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Station code"
            name="code"
            state={state}
            defaultValue={station?.code}
            placeholder="e.g. RJT"
            hint="Indian Railways code, letters only."
            required
          />
          <TextField
            label="Station name"
            name="name"
            state={state}
            defaultValue={station?.name}
            placeholder="e.g. Rajkot Junction"
            required
          />
          <TextField
            label="City"
            name="cityName"
            state={state}
            defaultValue={station?.city}
            placeholder="e.g. Kolkata"
            hint="Stations in the same city are grouped together."
            required
          />
          <TextField
            label="State"
            name="state"
            state={state}
            defaultValue={station?.state}
            placeholder="e.g. West Bengal"
          />
        </div>
        <CheckboxField
          label="Active"
          name="isActive"
          defaultChecked={station?.isActive ?? true}
          hint="Inactive stations can't be booked to or from."
        />
        <CheckboxField
          label="Proof of delivery required"
          name="podRequired"
          defaultChecked={station?.podRequired ?? false}
          hint="Deliveries here must record the receiver's name and mobile."
        />
        <CustomFieldsInput
          defs={fields}
          values={station?.customFields}
          scope={{ code: station?.code ?? null, city: station?.city ?? null }}
          errors={state.fieldErrors}
        />
        <div className="flex gap-2">
          <SubmitButton>{station ? 'Save changes' : 'Add station'}</SubmitButton>
          <Link href="/admin/stations" className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}
