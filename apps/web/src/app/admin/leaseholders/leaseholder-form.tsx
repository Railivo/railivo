'use client';

import {
  type AgentDto,
  type CustomFieldDto,
  LEASEHOLDER_SOURCE_LABELS,
  LEASEHOLDER_SOURCES,
  type LeaseholderDto,
} from '@railivo/shared';
import Link from 'next/link';
import { useActionState } from 'react';
import { CustomFieldsInput } from '@/components/custom-fields-input';
import {
  CheckboxField,
  FormAlert,
  SelectField,
  SubmitButton,
  TextAreaField,
  TextField,
} from '@/components/form';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveLeaseholderAction } from './actions';

export function LeaseholderForm({
  leaseholder,
  agents,
  fields = [],
}: {
  leaseholder?: LeaseholderDto;
  agents: AgentDto[];
  fields?: CustomFieldDto[];
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveLeaseholderAction.bind(null, leaseholder?.id ?? null),
    {},
  );

  return (
    <Card className="max-w-3xl p-6">
      <form action={action} className="space-y-5">
        <FormAlert state={state} />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Leaseholder name"
            name="name"
            state={state}
            defaultValue={leaseholder?.name}
            required
          />
          <TextField
            label="Contact person"
            name="contactName"
            state={state}
            defaultValue={leaseholder?.contactName}
          />
          <TextField
            label="Phone"
            name="phone"
            type="tel"
            inputMode="tel"
            state={state}
            defaultValue={leaseholder?.phone}
          />
          <TextField
            label="Email"
            name="email"
            type="email"
            state={state}
            defaultValue={leaseholder?.email}
          />
          <SelectField
            label="Found through"
            name="source"
            state={state}
            defaultValue={leaseholder?.source ?? 'IREPS'}
            options={LEASEHOLDER_SOURCES.map((value) => ({
              value,
              label: LEASEHOLDER_SOURCE_LABELS[value],
            }))}
            required
          />
          <SelectField
            label="Connected through agent"
            name="viaAgentId"
            state={state}
            defaultValue={leaseholder?.viaAgent?.id}
            emptyLabel="None / direct"
            options={agents.map((agent) => ({ value: agent.id, label: agent.name }))}
            hint="Railivo pays this agent, who pays the leaseholder."
          />
        </div>
        <TextAreaField
          label="Notes"
          name="notes"
          state={state}
          defaultValue={leaseholder?.notes}
          placeholder="e.g. IREPS tender reference, deposit terms, who referred them"
        />
        <CheckboxField
          label="Active"
          name="isActive"
          defaultChecked={leaseholder?.isActive ?? true}
        />
        <CustomFieldsInput
          defs={fields}
          values={leaseholder?.customFields}
          scope={{ source: leaseholder?.source ?? null }}
          errors={state.fieldErrors}
        />
        <div className="flex gap-2">
          <SubmitButton>{leaseholder ? 'Save changes' : 'Add leaseholder'}</SubmitButton>
          <Link href="/admin/leaseholders" className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}
