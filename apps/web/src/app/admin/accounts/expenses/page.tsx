import { type ExpenseHeadsDto, formatInr, LEDGER_GROUP_LABELS } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass, Card, EmptyState, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';

export const metadata: Metadata = { title: 'Expenses by head' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const field =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

/** What was spent on each expense head in a period, biggest first. */
export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const s = await searchParams;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const from = s.from && DATE.test(s.from) ? s.from : `${today.slice(0, 8)}01`;
  const to = s.to && DATE.test(s.to) ? s.to : today;
  const r = await adminFetch<ExpenseHeadsDto>(`/accounts/expenses?from=${from}&to=${to}`);

  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader
        title="Expenses by head"
        description="Direct expenses (agent service charges, loading) and office expenses for the period. Open a head for its entries."
      />
      <Card className="p-4">
        <form className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="block text-sm font-medium text-slate-700">
            From
            <input type="date" name="from" defaultValue={from} className={field} />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            To
            <input type="date" name="to" defaultValue={to} className={field} />
          </label>
          <button type="submit" className={`col-span-2 sm:col-span-1 ${buttonClass('primary')}`}>
            Show
          </button>
        </form>
      </Card>
      {r.rows.length === 0 ? (
        <EmptyState title="No expenses in this period" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Head</Th>
              <Th>Group</Th>
              <Th className="text-right">Amount</Th>
              <Th className="text-right">Share</Th>
            </tr>
          </thead>
          <tbody>
            {r.rows.map((row) => (
              <tr key={row.ledgerId} className="hover:bg-slate-50">
                <Td>
                  <Link
                    href={`/admin/accounts/ledgers/${row.ledgerId}?from=${from}&to=${to}`}
                    className="font-medium text-brand-700 hover:underline"
                  >
                    {row.name}
                  </Link>
                </Td>
                <Td className="text-xs text-slate-500">{LEDGER_GROUP_LABELS[row.group]}</Td>
                <Td className="text-right tabular-nums">{formatInr(row.amountPaise)}</Td>
                <Td className="text-right tabular-nums text-slate-500">
                  {r.totalPaise ? `${Math.round((row.amountPaise / r.totalPaise) * 100)}%` : ''}
                </Td>
              </tr>
            ))}
            <tr className="font-bold">
              <Td>Total</Td>
              <Td />
              <Td className="text-right tabular-nums">{formatInr(r.totalPaise)}</Td>
              <Td />
            </tr>
          </tbody>
        </Table>
      )}
    </div>
  );
}
