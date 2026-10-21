'use client';

import {
  LEDGER_GROUP_LABELS,
  type LedgerDto,
  type LedgerGroup,
  MANUAL_LEDGER_GROUPS,
  paiseToRupeesInput,
} from '@railivo/shared';
import { useActionState, useState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import { Hint } from '@/components/hint';
import { Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveLedgerAction } from '../actions';

const field =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft disabled:bg-slate-50';

/** Add a ledger, or change one (name, group, opening balance, bank details, Tally name). */
export function LedgerForm({ ledger }: { ledger?: LedgerDto }) {
  const [state, action] = useActionState<FormState, FormData>(
    saveLedgerAction.bind(null, ledger?.id ?? null),
    {},
  );
  const errors = state.fieldErrors ?? {};
  const [group, setGroup] = useState<LedgerGroup>(ledger?.group ?? 'INDIRECT_EXPENSE');
  // Railivo's own ledgers and those of customers, agents and leaseholders keep their group.
  const fixedGroup = Boolean(
    ledger && (ledger.systemKey || ledger.partyId || ledger.agentId || ledger.leaseholderId),
  );
  const opening = ledger?.openingBalancePaise ?? 0;

  return (
    <Card className="p-5">
      <form key={state.success} action={action} className="space-y-4">
        <FormAlert state={state} />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Name
            <input
              name="name"
              defaultValue={ledger?.name}
              required
              maxLength={80}
              className={field}
            />
            {errors.name ? (
              <span className="mt-1 block text-sm text-red-600">{errors.name}</span>
            ) : null}
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Group
            {fixedGroup ? <input type="hidden" name="group" value={group} /> : null}
            <select
              name={fixedGroup ? undefined : 'group'}
              value={group}
              onChange={(e) => setGroup(e.target.value as LedgerGroup)}
              disabled={fixedGroup}
              className={field}
            >
              {(fixedGroup ? [group] : MANUAL_LEDGER_GROUPS).map((g) => (
                <option key={g} value={g}>
                  {LEDGER_GROUP_LABELS[g]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem_1fr]">
          <label className="block text-sm font-medium text-slate-700">
            <span className="flex items-center gap-1.5">
              Opening balance (₹)
              <Hint>
                The balance on the day you start using the accounts book here, from your old books.
                Debit for money held or owed to you (cash, bank, customers, expenses); credit for
                what you owe or capital.
              </Hint>
            </span>
            <input
              name="opening"
              inputMode="decimal"
              defaultValue={opening ? paiseToRupeesInput(Math.abs(opening)) : ''}
              className={field}
            />
            {errors.openingBalancePaise ? (
              <span className="mt-1 block text-sm text-red-600">{errors.openingBalancePaise}</span>
            ) : null}
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Side
            <select name="side" defaultValue={opening < 0 ? 'CR' : 'DR'} className={field}>
              <option value="DR">Debit</option>
              <option value="CR">Credit</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            As on (optional)
            <input
              type="date"
              name="openingDate"
              defaultValue={ledger?.openingDate ?? ''}
              className={field}
            />
          </label>
        </div>
        {group === 'BANK' ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm font-medium text-slate-700">
              Bank
              <input
                name="bankName"
                defaultValue={ledger?.bankName ?? ''}
                maxLength={80}
                className={field}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Account number
              <input
                name="bankAccountNumber"
                defaultValue={ledger?.bankAccountNumber ?? ''}
                maxLength={40}
                className={field}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              IFSC
              <input
                name="bankIfsc"
                defaultValue={ledger?.bankIfsc ?? ''}
                maxLength={20}
                className={field}
              />
            </label>
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            <span className="flex items-center gap-1.5">
              Name in Tally (optional)
              <Hint>Used when exporting to Tally, if the ledger has another name there.</Hint>
            </span>
            <input
              name="tallyName"
              defaultValue={ledger?.tallyName ?? ''}
              maxLength={80}
              className={field}
            />
          </label>
          {ledger ? (
            <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700">
              <input type="hidden" name="activeShown" value="1" />
              <input
                type="checkbox"
                name="isActive"
                defaultChecked={ledger.isActive}
                className="size-4"
              />
              In use (shown when making vouchers)
            </label>
          ) : null}
        </div>
        <SubmitButton pendingText="Saving…">{ledger ? 'Save ledger' : 'Add ledger'}</SubmitButton>
      </form>
    </Card>
  );
}
