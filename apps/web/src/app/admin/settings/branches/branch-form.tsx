'use client';

import { type BranchDto, INDIAN_STATES } from '@railivo/shared';
import Link from 'next/link';
import { useActionState } from 'react';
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
import { saveBranchAction } from '../actions';

export function BranchForm({ branch }: { branch?: BranchDto }) {
  const [state, action] = useActionState<FormState, FormData>(
    saveBranchAction.bind(null, branch?.id ?? null),
    {},
  );

  return (
    <Card className="max-w-2xl p-6">
      <form action={action} className="space-y-5">
        <FormAlert state={state} />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Branch code"
            name="code"
            state={state}
            defaultValue={branch?.code}
            placeholder="e.g. RJT"
            hint="Used in bilty numbers."
            required
          />
          <TextField
            label="Branch name"
            name="name"
            state={state}
            defaultValue={branch?.name}
            placeholder="e.g. Rajkot"
            required
          />
          <TextField label="City" name="city" state={state} defaultValue={branch?.city} required />
          <SelectField
            label="State"
            name="stateCode"
            state={state}
            defaultValue={branch?.stateCode}
            emptyLabel="Choose…"
            options={INDIAN_STATES.map((s) => ({ value: s.code, label: `${s.name} (${s.code})` }))}
            required
          />
          <TextField
            label="GSTIN"
            name="gstin"
            state={state}
            defaultValue={branch?.gstin}
            hint="Bilties from this branch are issued under this GSTIN."
          />
          <TextField
            label="Phone"
            name="phone"
            type="tel"
            state={state}
            defaultValue={branch?.phone}
          />
        </div>
        <TextAreaField
          label="Address"
          name="address"
          state={state}
          defaultValue={branch?.address}
          hint="Printed in the bilty header."
        />
        <CheckboxField label="Active" name="isActive" defaultChecked={branch?.isActive ?? true} />
        <div className="flex gap-2">
          <SubmitButton>{branch ? 'Save branch' : 'Add branch'}</SubmitButton>
          <Link href="/admin/settings/branches" className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}
