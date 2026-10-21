import {
  formatInr,
  LEDGER_GROUP_LABELS,
  LEDGER_GROUPS,
  type TrialBalanceDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass, Card, EmptyState, PageHeader, Table, Td, Th } from '@/components/ui';
import { drCr } from '@/lib/accounts';
import { adminFetch } from '@/lib/admin';
import { formatDay } from '@/lib/dates';

export const metadata: Metadata = { title: 'Trial balance' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const field =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

/** Every ledger's balance on a date, by group. Debit and credit totals must match. */
export default async function TrialBalancePage({
  searchParams,
}: {
  searchParams: Promise<{ asOn?: string }>;
}) {
  const { asOn: asked } = await searchParams;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const asOn = asked && DATE.test(asked) ? asked : today;
  const tb = await adminFetch<TrialBalanceDto>(`/accounts/trial-balance?asOn=${asOn}`);
  const matched = tb.debitPaise === tb.creditPaise;

  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader
        title="Trial balance"
        description={`Every ledger’s balance on ${formatDay(asOn)}. Debits and credits always match, because every voucher balances.`}
      />
      <Card className="p-4">
        <form className="flex flex-wrap items-end gap-3">
          <label className="block text-sm font-medium text-slate-700">
            As on
            <input type="date" name="asOn" defaultValue={asOn} className={field} />
          </label>
          <button type="submit" className={buttonClass('primary')}>
            Show
          </button>
        </form>
      </Card>
      {tb.openingDifferencePaise ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          The opening balances don’t match each other by {drCr(tb.openingDifferencePaise)}. Check
          the opening balances entered on the ledgers against your old books.
        </p>
      ) : null}
      {tb.rows.length === 0 ? (
        <EmptyState title="Nothing in the books yet">
          Opening balances and vouchers show here.
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Ledger</Th>
              <Th className="text-right">Debit</Th>
              <Th className="text-right">Credit</Th>
            </tr>
          </thead>
          <tbody>
            {LEDGER_GROUPS.flatMap((g) => {
              const rows = tb.rows.filter((r) => r.group === g);
              if (!rows.length) return [];
              return [
                <tr key={g} className="bg-slate-50">
                  <Td
                    colSpan={3}
                    className="text-xs font-semibold uppercase tracking-wide text-slate-500"
                  >
                    {LEDGER_GROUP_LABELS[g]}
                  </Td>
                </tr>,
                ...rows.map((r) => (
                  <tr key={r.ledgerId} className="hover:bg-slate-50">
                    <Td>
                      <Link
                        href={`/admin/accounts/ledgers/${r.ledgerId}?to=${asOn}`}
                        className="text-brand-700 hover:underline"
                      >
                        {r.name}
                      </Link>
                    </Td>
                    <Td className="text-right tabular-nums">
                      {r.balancePaise > 0 ? formatInr(r.balancePaise) : ''}
                    </Td>
                    <Td className="text-right tabular-nums">
                      {r.balancePaise < 0 ? formatInr(-r.balancePaise) : ''}
                    </Td>
                  </tr>
                )),
              ];
            })}
            <tr className={`font-bold ${matched ? '' : 'text-red-700'}`}>
              <Td>Total</Td>
              <Td className="text-right tabular-nums">{formatInr(tb.debitPaise)}</Td>
              <Td className="text-right tabular-nums">{formatInr(tb.creditPaise)}</Td>
            </tr>
          </tbody>
        </Table>
      )}
    </div>
  );
}
