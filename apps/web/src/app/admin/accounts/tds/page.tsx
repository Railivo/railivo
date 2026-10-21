import { formatInr, type TdsRegisterDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass, Card, EmptyState, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDay } from '@/lib/dates';

export const metadata: Metadata = { title: 'TDS register' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const field =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

/** TDS customers deducted when paying, to match against Form 26AS and claim. */
export default async function TdsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const s = await searchParams;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const from = s.from && DATE.test(s.from) ? s.from : `${today.slice(0, 8)}01`;
  const to = s.to && DATE.test(s.to) ? s.to : today;
  const r = await adminFetch<TdsRegisterDto>(`/accounts/tds?from=${from}&to=${to}`);

  return (
    <div className="max-w-6xl space-y-5">
      <PageHeader
        title="TDS register"
        description="TDS your customers deducted when paying. Match it with Form 26AS before claiming it; the total is in the TDS receivable ledger."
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
        <EmptyState title="No TDS deducted in this period">
          TDS is entered with a payment when a customer deducts it.
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Date</Th>
              <Th>Receipt</Th>
              <Th>Bilty</Th>
              <Th>Customer</Th>
              <Th className="text-right">Received</Th>
              <Th className="text-right">TDS</Th>
            </tr>
          </thead>
          <tbody>
            {r.rows.map((row) => (
              <tr key={row.collectionId} className="hover:bg-slate-50">
                <Td>{formatDay(row.receivedOn)}</Td>
                <Td className="font-mono text-xs">{row.receiptNumber ?? '–'}</Td>
                <Td>
                  <Link
                    href={`/admin/bilties/${row.biltyId}`}
                    className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                  >
                    {row.biltyNumber}
                  </Link>
                </Td>
                <Td>
                  {row.customer}
                  {row.gstin ? (
                    <span className="block font-mono text-xs text-slate-500">{row.gstin}</span>
                  ) : null}
                </Td>
                <Td className="text-right tabular-nums">{formatInr(row.amountPaise)}</Td>
                <Td className="text-right font-semibold tabular-nums">{formatInr(row.tdsPaise)}</Td>
              </tr>
            ))}
            <tr className="font-bold">
              <Td>Total</Td>
              <Td />
              <Td />
              <Td />
              <Td />
              <Td className="text-right tabular-nums">{formatInr(r.tdsPaise)}</Td>
            </tr>
          </tbody>
        </Table>
      )}
    </div>
  );
}
