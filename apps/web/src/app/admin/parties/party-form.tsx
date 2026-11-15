'use client';

import {
  CREDIT_CYCLE_LABELS,
  CREDIT_CYCLES,
  type CustomFieldDto,
  type PartyDto,
  paiseToRupeesInput,
} from '@railivo/shared';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { CustomFieldsInput } from '@/components/custom-fields-input';
import { FormAlert, SelectField, SubmitButton, TextAreaField, TextField } from '@/components/form';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { savePartyAction } from './actions';

export function PartyForm({ party, fields = [] }: { party?: PartyDto; fields?: CustomFieldDto[] }) {
  const [state, action] = useActionState<FormState, FormData>(
    savePartyAction.bind(null, party?.id ?? null),
    {},
  );
  const [credit, setCredit] = useState(party?.isCreditCustomer ?? false);

  return (
    <Card className="max-w-2xl p-6">
      <form action={action} className="space-y-5">
        <FormAlert state={state} />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Name"
            name="name"
            state={state}
            defaultValue={party?.name}
            required
            className="sm:col-span-2"
          />
          <TextField
            label="GSTIN"
            name="gstin"
            state={state}
            defaultValue={party?.gstin}
            hint="Decides CGST + SGST or IGST when this party is billed."
          />
          <TextField
            label="Mobile"
            name="mobile"
            type="tel"
            state={state}
            defaultValue={party?.mobile}
          />
          <TextField label="City" name="city" state={state} defaultValue={party?.city} />
          <TextField
            label="Email"
            name="email"
            type="email"
            state={state}
            defaultValue={party?.email}
          />
        </div>
        <TextAreaField label="Address" name="address" state={state} defaultValue={party?.address} />

        <div className="rounded-lg border border-slate-200 p-4">
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              name="isCreditCustomer"
              checked={credit}
              onChange={(e) => setCredit(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300"
            />
            <span>
              Credit customer (TBB)
              <span className="block text-xs text-slate-500">
                TBB bilties can only be billed to credit customers.
              </span>
            </span>
          </label>
          {credit ? (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Billed"
                name="creditCycle"
                state={state}
                defaultValue={party?.creditCycle ?? 'MONTHLY'}
                options={CREDIT_CYCLES.map((c) => ({ value: c, label: CREDIT_CYCLE_LABELS[c] }))}
                required
              />
              <TextField
                label="Credit limit (₹)"
                name="creditLimit"
                errorKey="creditLimitPaise"
                inputMode="decimal"
                state={state}
                defaultValue={
                  party?.creditLimitPaise != null ? paiseToRupeesInput(party.creditLimitPaise) : ''
                }
                hint="Most they may owe on TBB bilties. A bilty that goes over it is booked but held until a manager approves. Leave empty for no limit."
              />
            </div>
          ) : null}
        </div>

        <TextAreaField label="Notes" name="notes" state={state} defaultValue={party?.notes} />
        <CustomFieldsInput
          defs={fields}
          values={party?.customFields}
          scope={{
            is_credit_customer: party?.isCreditCustomer ?? false,
            has_gstin: Boolean(party?.gstin),
            city: party?.city ?? null,
          }}
          errors={state.fieldErrors}
        />
        <div className="flex gap-2">
          <SubmitButton>{party ? 'Save party' : 'Add party'}</SubmitButton>
          <Link href="/admin/parties" className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}
