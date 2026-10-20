'use client';

import { type ModeSettingDto, TRANSPORT_MODE_LABELS } from '@railivo/shared';
import { useActionState } from 'react';
import { CheckboxField, FormAlert, SubmitButton, TextField } from '@/components/form';
import { Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveModeAction } from '../actions';

export function ModeForm({ setting, canEdit }: { setting: ModeSettingDto; canEdit: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(
    saveModeAction.bind(null, setting.mode),
    {},
  );
  return (
    <Card className="p-5">
      <form action={action} className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            {TRANSPORT_MODE_LABELS[setting.mode]}
          </h2>
          <FormAlert state={state} />
        </div>
        <fieldset disabled={!canEdit} className="space-y-4">
          <CheckboxField
            label="Enabled"
            name="enabled"
            defaultChecked={setting.enabled}
            hint="Ops can only create bilties for enabled modes."
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField
              label="Code in bilty numbers"
              name="code"
              state={state}
              defaultValue={setting.code}
              required
            />
            <TextField
              label="GST rate (%)"
              name="gstRate"
              errorKey="gstRateBps"
              inputMode="decimal"
              state={state}
              defaultValue={String(setting.gstRateBps / 100)}
              required
            />
            <TextField
              label="Vehicle field label"
              name="vehicleLabel"
              state={state}
              defaultValue={setting.vehicleLabel}
              required
            />
            <TextField
              label="SAC code"
              name="sacCode"
              inputMode="numeric"
              state={state}
              defaultValue={setting.sacCode}
              hint="For the GST summary. Confirm with your CA."
            />
          </div>
        </fieldset>
        {canEdit ? <SubmitButton variant="secondary">Save</SubmitButton> : null}
      </form>
    </Card>
  );
}
