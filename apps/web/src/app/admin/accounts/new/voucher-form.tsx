'use client';

import {
  EXPENSE_GROUPS,
  formatInr,
  INCOME_GROUPS,
  LEDGER_GROUP_LABELS,
  LEDGER_GROUPS,
  type LedgerGroup,
  type LedgerOption,
  MANUAL_VOUCHER_TYPES,
  type ManualVoucherType,
  MONEY_GROUPS,
  VOUCHER_TYPE_LABELS,
} from '@railivo/shared';
import { Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useMemo, useState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import { buttonClass, Card } from '@/components/ui';
import { readRupees } from '@/lib/amounts';
import type { FormState } from '@/lib/forms';
import { createVoucherAction } from '../actions';

const field =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

/** What each type means, shown under the type picker. */
const TYPE_HINTS: Record<ManualVoucherType, string> = {
  RECEIPT: 'Money received into cash or a bank account, e.g. from a customer.',
  PAYMENT: 'Money paid out of cash or a bank account, e.g. to an agent or a leaseholder.',
  EXPENSE: 'An office or running expense paid in cash or from a bank account.',
  INCOME: 'Other income received, e.g. interest or scrap sale.',
  CONTRA: 'Money moved between cash and bank, e.g. cash deposited or withdrawn.',
  JOURNAL: 'Any other entry between ledgers, e.g. a correction or an adjustment.',
};

/** Which ledgers fit on the other side of each simple type. */
function otherSide(type: ManualVoucherType, group: LedgerGroup) {
  if (type === 'EXPENSE') return EXPENSE_GROUPS.includes(group);
  if (type === 'INCOME') return INCOME_GROUPS.includes(group);
  if (type === 'CONTRA') return MONEY_GROUPS.includes(group);
  return !MONEY_GROUPS.includes(group);
}

function LedgerSelect({
  name,
  value,
  onChange,
  options,
  label,
}: {
  name: string;
  value: string;
  onChange: (v: string) => void;
  options: LedgerOption[];
  label: string;
}) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <select
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
        className={field}
      >
        <option value="" disabled>
          Choose…
        </option>
        {LEDGER_GROUPS.map((g) => {
          const inGroup = options.filter((o) => o.group === g);
          return inGroup.length ? (
            <optgroup key={g} label={LEDGER_GROUP_LABELS[g]}>
              {inGroup.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </optgroup>
          ) : null;
        })}
      </select>
    </label>
  );
}

type JournalLine = { key: number; ledgerId: string; debit: string; credit: string };

export function VoucherForm({
  options,
  initialType,
}: {
  options: LedgerOption[];
  initialType: ManualVoucherType;
}) {
  const [state, action] = useActionState<FormState, FormData>(createVoucherAction, {});
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const [type, setType] = useState<ManualVoucherType>(initialType);
  const [date, setDate] = useState(today);
  const [narration, setNarration] = useState('');
  const [reference, setReference] = useState('');
  const [money, setMoney] = useState('');
  const [other, setOther] = useState('');
  const [amount, setAmount] = useState('');
  const [lines, setLines] = useState<JournalLine[]>([
    { key: 1, ledgerId: '', debit: '', credit: '' },
    { key: 2, ledgerId: '', debit: '', credit: '' },
  ]);

  const moneyOptions = options.filter((o) => MONEY_GROUPS.includes(o.group));
  const otherOptions = options.filter((o) => otherSide(type, o.group));
  const amt = readRupees(amount);

  const journal = useMemo(() => {
    const rows = lines.map((l) => ({
      ledgerId: l.ledgerId,
      debitPaise: readRupees(l.debit).paise ?? 0,
      creditPaise: readRupees(l.credit).paise ?? 0,
    }));
    const debit = rows.reduce((s, r) => s + r.debitPaise, 0);
    const credit = rows.reduce((s, r) => s + r.creditPaise, 0);
    return { rows: rows.filter((r) => r.ledgerId), debit, credit };
  }, [lines]);

  // Receipts and income put money in (debit cash/bank); payments and expenses take it out.
  const paise = amt.paise ?? 0;
  const simpleLines =
    type === 'CONTRA'
      ? [
          { ledgerId: other, debitPaise: paise, creditPaise: 0 },
          { ledgerId: money, debitPaise: 0, creditPaise: paise },
        ]
      : type === 'RECEIPT' || type === 'INCOME'
        ? [
            { ledgerId: money, debitPaise: paise, creditPaise: 0 },
            { ledgerId: other, debitPaise: 0, creditPaise: paise },
          ]
        : [
            { ledgerId: other, debitPaise: paise, creditPaise: 0 },
            { ledgerId: money, debitPaise: 0, creditPaise: paise },
          ];
  const payload = JSON.stringify({
    type,
    date,
    narration,
    reference,
    lines: type === 'JOURNAL' ? journal.rows : simpleLines,
  });
  const balanced = type !== 'JOURNAL' || (journal.debit === journal.credit && journal.debit > 0);

  const moneyLabel =
    type === 'CONTRA'
      ? 'From (cash or bank)'
      : type === 'RECEIPT' || type === 'INCOME'
        ? 'Received into'
        : 'Paid from';
  const otherLabel =
    type === 'RECEIPT'
      ? 'Received from'
      : type === 'PAYMENT'
        ? 'Paid to'
        : type === 'EXPENSE'
          ? 'Expense head'
          : type === 'INCOME'
            ? 'Income head'
            : 'To (cash or bank)';

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="payload" value={payload} />
      <FormAlert state={state} />
      <div className="flex flex-wrap gap-2">
        {MANUAL_VOUCHER_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setType(t);
              setOther('');
            }}
            aria-pressed={t === type}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold ${
              t === type ? 'bg-ink text-white shadow-float' : 'bg-white text-slate-700 shadow-soft'
            }`}
          >
            {VOUCHER_TYPE_LABELS[t]}
          </button>
        ))}
      </div>
      <p className="text-sm text-slate-600">{TYPE_HINTS[type]}</p>

      <Card className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <label className="block text-sm font-medium text-slate-700">
            Date
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className={field}
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Reference (optional)
            <input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              maxLength={80}
              placeholder="UTR, cheque or bill number"
              className={field}
            />
          </label>
        </div>

        {type === 'JOURNAL' ? (
          <div className="space-y-2">
            {lines.map((l, i) => (
              <div
                key={l.key}
                className="grid gap-2 sm:grid-cols-[1fr_8rem_8rem_auto] sm:items-end"
              >
                <LedgerSelect
                  name={`ledger-${l.key}`}
                  label={i === 0 ? 'Ledger' : ''}
                  value={l.ledgerId}
                  onChange={(v) =>
                    setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, ledgerId: v } : x)))
                  }
                  options={options}
                />
                <label className="block text-sm font-medium text-slate-700">
                  {i === 0 ? 'Debit (₹)' : ''}
                  <input
                    inputMode="decimal"
                    value={l.debit}
                    onChange={(e) =>
                      setLines((ls) =>
                        ls.map((x) =>
                          x.key === l.key ? { ...x, debit: e.target.value, credit: '' } : x,
                        ),
                      )
                    }
                    aria-label="Debit"
                    className={field}
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  {i === 0 ? 'Credit (₹)' : ''}
                  <input
                    inputMode="decimal"
                    value={l.credit}
                    onChange={(e) =>
                      setLines((ls) =>
                        ls.map((x) =>
                          x.key === l.key ? { ...x, credit: e.target.value, debit: '' } : x,
                        ),
                      )
                    }
                    aria-label="Credit"
                    className={field}
                  />
                </label>
                <button
                  type="button"
                  disabled={lines.length <= 2}
                  onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                  aria-label="Remove line"
                  className="mb-1 rounded-md p-2 text-red-600 hover:bg-red-50 disabled:opacity-30"
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setLines((ls) => [
                    ...ls,
                    {
                      key: Math.max(...ls.map((x) => x.key)) + 1,
                      ledgerId: '',
                      debit: '',
                      credit: '',
                    },
                  ])
                }
                className={buttonClass('secondary')}
              >
                <Plus className="size-4" aria-hidden /> Add line
              </button>
              <p
                className={`text-sm font-semibold tabular-nums ${balanced ? 'text-green-700' : 'text-red-700'}`}
              >
                Debit {formatInr(journal.debit)} · Credit {formatInr(journal.credit)}
                {balanced ? ' · balanced' : ' · must be equal'}
              </p>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-[1fr_1fr_10rem]">
            <LedgerSelect
              name="money"
              label={moneyLabel}
              value={money}
              onChange={setMoney}
              options={moneyOptions}
            />
            <LedgerSelect
              name="other"
              label={otherLabel}
              value={other}
              onChange={setOther}
              options={otherOptions}
            />
            <label className="block text-sm font-medium text-slate-700">
              Amount (₹)
              <input
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                className={field}
              />
              {amt.error ? (
                <span className="mt-1 block text-sm text-red-600">{amt.error}</span>
              ) : null}
            </label>
          </div>
        )}

        <label className="block text-sm font-medium text-slate-700">
          Narration
          <textarea
            value={narration}
            onChange={(e) => setNarration(e.target.value)}
            required
            rows={2}
            maxLength={300}
            placeholder="What this is for; printed in the books"
            className={field}
          />
        </label>
      </Card>

      <div className="flex flex-wrap gap-2">
        <SubmitButton
          pendingText="Saving…"
          hint="Gives the voucher the next number for its type and year and posts it to the ledgers. Vouchers are never deleted; a mistake is corrected by reversing it."
        >
          Save voucher
        </SubmitButton>
        <Link href="/admin/accounts" className={buttonClass('secondary')}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
