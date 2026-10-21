import {
  formatInr,
  LEDGER_GROUP_LABELS,
  type LedgerStatementDto,
  VOUCHER_TYPE_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { buttonClass, Card, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { drCr } from '@/lib/accounts';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import { userCan } from '@/lib/session';
import { LedgerForm } from '../ledger-form';

export const metadata: Metadata = { title: 'Ledger' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const field =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

/** A ledger's statement for a period: opening, every voucher with a running balance, closing. */
export default async function LedgerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const [{ id }, s] = await Promise.all([params, searchParams]);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const from = s.from && DATE.test(s.from) ? s.from : `${today.slice(0, 8)}01`;
  const to = s.to && DATE.test(s.to) ? s.to : today;
  const [st, canChange] = await Promise.all([
    adminFetch<LedgerStatementDto>(`/accounts/ledgers/${id}/statement?from=${from}&to=${to}`).catch(
      (error) => {
        if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
        throw error;
      },
    ),
    userCan('accounts', 'FULL'),
  ]);
  const l = st.ledger;
  const book = l.group === 'CASH' ? 'Cash book' : l.group === 'BANK' ? 'Bank book' : 'Ledger';

  return (
    <div className="max-w-6xl space-y-5">
      <PageHeader
        title={l.name}
        description={`${book} · ${LEDGER_GROUP_LABELS[l.group]} · balance today ${drCr(l.balancePaise)}`}
        back={{ href: '/admin/accounts/ledgers', label: 'Ledgers' }}
        actions={
          l.group === 'BANK' ? (
            <LinkButton
              href={`/admin/accounts/ledgers/${l.id}/reconcile`}
              variant="secondary"
              hint="Match this bank book with the bank statement: mark each entry the statement shows."
            >
              Reconcile with statement
            </LinkButton>
          ) : null
        }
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
      <Table>
        <thead>
          <tr>
            <Th>Date</Th>
            <Th>Voucher</Th>
            <Th>Against</Th>
            <Th>Narration</Th>
            <Th className="text-right">Debit</Th>
            <Th className="text-right">Credit</Th>
            <Th className="text-right">Balance</Th>
          </tr>
        </thead>
        <tbody>
          <tr className="bg-slate-50 font-medium">
            <Td>{formatDay(from)}</Td>
            <Td colSpan={5}>Opening balance</Td>
            <Td className="text-right tabular-nums">{drCr(st.openingPaise)}</Td>
          </tr>
          {st.rows.map((r, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a voucher can touch a ledger twice
            <tr key={i} className="align-top hover:bg-slate-50">
              <Td>{formatDay(r.date)}</Td>
              <Td>
                <Link
                  href={`/admin/accounts/vouchers/${r.voucherId}`}
                  className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                >
                  {r.number}
                </Link>
                <span className="block text-xs text-slate-500">{VOUCHER_TYPE_LABELS[r.type]}</span>
              </Td>
              <Td className="text-xs">{r.against}</Td>
              <Td className="max-w-xs text-xs">{r.narration}</Td>
              <Td className="text-right tabular-nums">
                {r.debitPaise ? formatInr(r.debitPaise) : ''}
              </Td>
              <Td className="text-right tabular-nums">
                {r.creditPaise ? formatInr(r.creditPaise) : ''}
              </Td>
              <Td className="text-right tabular-nums">{drCr(r.balancePaise)}</Td>
            </tr>
          ))}
          <tr className="bg-slate-50 font-semibold">
            <Td>{formatDay(to)}</Td>
            <Td colSpan={3}>Closing balance</Td>
            <Td className="text-right tabular-nums">{formatInr(st.debitPaise)}</Td>
            <Td className="text-right tabular-nums">{formatInr(st.creditPaise)}</Td>
            <Td className="text-right tabular-nums">{drCr(st.closingPaise)}</Td>
          </tr>
        </tbody>
      </Table>
      {canChange ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Ledger details
          </h2>
          <LedgerForm ledger={l} />
        </section>
      ) : null}
    </div>
  );
}
