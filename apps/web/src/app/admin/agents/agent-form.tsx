'use client';

import type { AgentDto, CustomFieldDto, StationRef } from '@railivo/shared';
import Link from 'next/link';
import { useActionState } from 'react';
import { CustomFieldsInput } from '@/components/custom-fields-input';
import {
  CheckboxField,
  FormAlert,
  SubmitButton,
  TextAreaField,
  TextField,
} from '@/components/form';
import { StationPicker } from '@/components/station-picker';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveAgentAction } from './actions';

export function AgentForm({
  agent,
  stations,
  fields = [],
}: {
  agent?: AgentDto;
  stations: StationRef[];
  fields?: CustomFieldDto[];
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveAgentAction.bind(null, agent?.id ?? null),
    {},
  );

  return (
    <Card className="max-w-3xl p-6">
      <form action={action} className="space-y-5">
        <FormAlert state={state} />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Agent or business name"
            name="name"
            state={state}
            defaultValue={agent?.name}
            required
          />
          <TextField
            label="Contact person"
            name="contactName"
            state={state}
            defaultValue={agent?.contactName}
          />
          <TextField
            label="Phone"
            name="phone"
            type="tel"
            inputMode="tel"
            state={state}
            defaultValue={agent?.phone}
            placeholder="+91 98765 43210"
            required
          />
          <TextField
            label="Alternate phone"
            name="altPhone"
            type="tel"
            inputMode="tel"
            state={state}
            defaultValue={agent?.altPhone}
          />
          <TextField
            label="Email"
            name="email"
            type="email"
            state={state}
            defaultValue={agent?.email}
          />
        </div>
        <StationPicker
          label="Stations this agent works"
          name="stationIds"
          stations={stations}
          defaultSelected={agent?.stations.map((s) => s.id)}
        />
        <TextAreaField
          label="Notes"
          name="notes"
          state={state}
          defaultValue={agent?.notes}
          placeholder="e.g. trains they handle, working hours, payment terms"
        />
        <CheckboxField label="Active" name="isActive" defaultChecked={agent?.isActive ?? true} />
        <CustomFieldsInput
          defs={fields}
          values={agent?.customFields}
          scope={{ stations: agent?.stations.length ?? 0 }}
          errors={state.fieldErrors}
        />
        <div className="flex gap-2">
          <SubmitButton>{agent ? 'Save changes' : 'Add agent'}</SubmitButton>
          <Link href="/admin/agents" className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}
