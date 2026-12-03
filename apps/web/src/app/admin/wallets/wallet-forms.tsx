'use client';

import { PAYMENT_MODE_LABELS, PAYMENT_MODES, type WalletHolder } from '@railivo/shared';
import { ActionForm, ConfirmSubmit, inputClass } from '@/components/action-forms';
import { SubmitButton } from '@/components/form';
import { cancelWalletEntryAction, walletCreditAction, walletMoneyAction } from './actions';

type Who = { holder: WalletHolder; holderId: string };

/** Money added to the wallet, or given back (decision 0067). */
export function MoneyForm({
  who,
  kind,
  today,
}: {
  who: Who;
  kind: 'TOPUP' | 'REFUND';
  today: string;
}) {
  return (
    <ActionForm action={walletMoneyAction.bind(null, who, kind)}>
      {(state) => (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-sm font-medium text-slate-700">
              Amount (₹)
              <input name="amount" inputMode="decimal" required className={inputClass} />
              {state.fieldErrors?.amountPaise ? (
                <span className="text-xs text-red-600">{state.fieldErrors.amountPaise}</span>
              ) : null}
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Date
              <input
                name="entryDate"
                type="date"
                required
                defaultValue={today}
                className={inputClass}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              How
              <select name="mode" defaultValue="UPI" className={inputClass}>
                {PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_MODE_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              Reference
              <input
                name="reference"
                maxLength={80}
                placeholder="UTR, cheque no."
                className={inputClass}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Note (optional)
              <input name="note" maxLength={300} className={inputClass} />
            </label>
          </div>
          <SubmitButton
            variant={kind === 'TOPUP' ? 'primary' : 'secondary'}
            pendingText="Saving…"
            hint={
              kind === 'TOPUP'
                ? 'Records money received into the wallet. It goes into cash or bank in the accounts, held on their ledger.'
                : 'Records money paid back out of the wallet. It can’t take the wallet below zero.'
            }
          >
            {kind === 'TOPUP' ? 'Add money' : 'Record money given back'}
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function CreditForm({ who, current }: { who: Who; current: string }) {
  const agent = who.holder === 'AGENT';
  return (
    <ActionForm
      action={walletCreditAction.bind(null, who)}
      className="flex flex-wrap items-end gap-2"
    >
      {(state) => (
        <>
          <label className="block text-sm font-medium text-slate-700">
            {agent ? 'To Pay credit limit (₹)' : 'Credit allowed (₹)'}
            <input
              name="credit"
              inputMode="decimal"
              defaultValue={current}
              placeholder={agent ? 'No limit' : 'None'}
              className={`${inputClass} max-w-40`}
            />
            {state.fieldErrors?.creditLimitPaise ? (
              <span className="text-xs text-red-600">{state.fieldErrors.creditLimitPaise}</span>
            ) : null}
          </label>
          <SubmitButton
            variant="secondary"
            pendingText="Saving…"
            hint={
              agent
                ? 'How much To Pay cash this agent may hold beyond the money in their wallet. Past it, they must send money to the office before collecting more. Leave empty for no limit.'
                : 'How far below zero the wallet may go when paying for bilties. Leave empty to allow none.'
            }
          >
            Save credit
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function CancelEntryForm({ who, id }: { who: Who; id: string }) {
  return (
    <ActionForm action={cancelWalletEntryAction.bind(null, who, id)} className="flex gap-2">
      {() => (
        <>
          <input
            name="reason"
            required
            minLength={3}
            maxLength={300}
            placeholder="Why cancel?"
            aria-label="Reason for cancelling"
            className={`${inputClass} mt-0`}
          />
          <ConfirmSubmit
            variant="danger"
            confirm="Cancel this entry? The wallet balance and the accounts are put back."
            hint="Undoes a mistaken entry: the balance goes back and its voucher is reversed. It stays on record."
          >
            Cancel
          </ConfirmSubmit>
        </>
      )}
    </ActionForm>
  );
}
