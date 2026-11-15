'use client';

import {
  COMMISSION_BASES,
  COMMISSION_BASIS_LABELS,
  COMMISSION_EARNER_LABELS,
  COMMISSION_EARNERS,
  type CommissionBasis,
  type CommissionEarner,
  type CommissionOptionsDto,
  type CommissionRuleDto,
  paiseToRupeesInput,
} from '@railivo/shared';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { FormAlert, SelectField, SubmitButton, TextField } from '@/components/form';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveCommissionRuleAction } from './actions';

const selectClass =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

/** One commission rule: who earns, on which bilties, and how much (decision 0061). */
export function RuleForm({
  rule,
  options,
}: {
  rule?: CommissionRuleDto;
  options: CommissionOptionsDto;
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveCommissionRuleAction.bind(null, rule?.id ?? null),
    {},
  );
  const [earner, setEarner] = useState<CommissionEarner>(rule?.earner ?? 'DESTINATION_AGENT');
  const [basis, setBasis] = useState<CommissionBasis>(rule?.basis ?? 'PERCENT_OF_FREIGHT');
  const people = earner === 'STAFF' ? options.staff : options.agents;
  const percent = basis === 'PERCENT_OF_FREIGHT';
  const rate = !rule
    ? ''
    : rule.basis === 'PERCENT_OF_FREIGHT'
      ? String(rule.value / 100)
      : paiseToRupeesInput(rule.value);

  return (
    <Card className="p-6">
      <form action={action} className="space-y-5">
        <h2 className="font-semibold text-slate-900">
          {rule ? `Edit “${rule.name}”` : 'New rule'}
        </h2>
        <FormAlert state={state} />
        <TextField
          label="Name"
          name="name"
          state={state}
          defaultValue={rule?.name}
          placeholder="e.g. Destination agents, 2% of freight"
          required
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Who earns
            <select
              name="earner"
              value={earner}
              onChange={(e) => setEarner(e.target.value as CommissionEarner)}
              className={selectClass}
            >
              {COMMISSION_EARNERS.map((e) => (
                <option key={e} value={e}>
                  {COMMISSION_EARNER_LABELS[e]}
                </option>
              ))}
            </select>
          </label>
          <SelectField
            key={earner}
            label={earner === 'STAFF' ? 'Which staff member' : 'Which agent'}
            name="earnerId"
            state={state}
            defaultValue={rule?.earner === earner ? rule.earnerRef?.id : ''}
            emptyLabel={earner === 'STAFF' ? 'All staff' : 'All agents'}
            options={people.map((p) => ({ value: p.id, label: p.name }))}
            hint="A rule for one named person beats a rule for all."
          />
          <SelectField
            label="For which customer"
            name="partyId"
            state={state}
            defaultValue={rule?.party?.id}
            emptyLabel="Every customer"
            options={options.parties.map((p) => ({ value: p.id, label: p.name }))}
            hint="Only bilties billed to this customer. Leave as every customer for a general rule."
          />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Worked out as
            <select
              name="basis"
              value={basis}
              onChange={(e) => setBasis(e.target.value as CommissionBasis)}
              className={selectClass}
            >
              {COMMISSION_BASES.map((b) => (
                <option key={b} value={b}>
                  {COMMISSION_BASIS_LABELS[b]}
                </option>
              ))}
            </select>
          </label>
          <TextField
            key={percent ? 'percent' : 'amount'}
            label={percent ? 'Percent (%)' : 'Amount (₹)'}
            name="rate"
            errorKey="value"
            inputMode="decimal"
            state={state}
            defaultValue={rule && (rule.basis === 'PERCENT_OF_FREIGHT') === percent ? rate : ''}
            placeholder={percent ? 'e.g. 2.5' : 'e.g. 1.50'}
            required
          />
        </div>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={rule?.isActive ?? true}
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
          />
          <span>
            In use
            <span className="block text-xs text-slate-500">
              Untick to stop the rule. What was already earned stays as it was.
            </span>
          </span>
        </label>
        <div className="flex gap-2">
          <SubmitButton
            pendingText="Saving…"
            hint="Applies to bilties delivered from now on. Commissions already earned keep the rate of the day they were delivered."
          >
            {rule ? 'Save rule' : 'Add rule'}
          </SubmitButton>
          {rule ? (
            <Link href="/admin/settings/commissions" className={buttonClass('secondary')}>
              Cancel
            </Link>
          ) : null}
        </div>
      </form>
    </Card>
  );
}
