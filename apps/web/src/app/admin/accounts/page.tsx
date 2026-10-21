import { formatInr, VOUCHER_TYPE_LABELS, VOUCHER_TYPES, type VoucherDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Badge,
  buttonClass,
  Card,
  EmptyState,
  LinkButton,
  PageHeader,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDay } from '@/lib/dates';
import { userCan } from '@/lib/session';
import { SyncBooksButton } from './sync-button';

export const metadata: Metadata = { title: 'Day book' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const field =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

/** Every voucher in a period, oldest first: the day book (docs/PLAN.md 5.11). */
export default async function DayBookPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; type?: string }>;
}) {
  const s = await searchParams;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const from = s.from && DATE.test(s.from) ? s.from : today;
  const to = s.to && DATE.test(s.to) ? s.to : from;
  const type = VOUCHER_TYPES.find((t) => t === s.type);
  const [vouchers, canEdit, canFull] = await Promise.all([
    adminFetch<VoucherDto[]>(
      `/accounts/vouchers?${new URLSearchParams({ from, to, ...(type ? { type } : {}) })}`,
    ),
    userCan('accounts', 'EDIT'),
    userCan('accounts', 'FULL'),
  ]);
  const total = vouchers.reduce((sum, v) => sum + v.totalPaise, 0);

  return (
    <div className="max-w-6xl space-y-5">
      <PageHeader
        title="Day book"
        description="Every voucher by date. Bilties, payments, remittances, loading charges and notes post their own; the rest are entered here. Vouchers are never deleted; a mistake is corrected by a reversal."
        actions={
          <>
            {canFull ? <SyncBooksButton /> : null}
            {canEdit ? (
              <LinkButton
                href="/admin/accounts/new"
                hint="Record a receipt, payment, expense, income, contra (cash ↔ bank) or journal."
              >
                New voucher
              </LinkButton>
            ) : null}
          </>
        }
      />
      <Card className="p-4">
        <form className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:items-end">
          <label className="block text-sm font-medium text-slate-700">
            From
            <input type="date" name="from" defaultValue={from} className={field} />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            To
            <input type="date" name="to" defaultValue={to} className={field} />
          </label>
          <label className="col-span-2 block text-sm font-medium text-slate-700 sm:col-span-1">
            Type
            <select name="type" defaultValue={type ?? ''} className={field}>
              <option value="">All vouchers</option>
              {VOUCHER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {VOUCHER_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={`col-span-2 sm:col-span-1 ${buttonClass('primary')}`}>
            Show
          </button>
        </form>
      </Card>
      {vouchers.length === 0 ? (
        <EmptyState title="No vouchers in this period">
          {canEdit ? 'Add one with New voucher.' : 'Choose other dates.'}
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Date</Th>
              <Th>Voucher</Th>
              <Th>Debit</Th>
              <Th>Credit</Th>
              <Th>Narration</Th>
              <Th className="text-right">Amount</Th>
            </tr>
          </thead>
          <tbody>
            {vouchers.map((v) => (
              <tr key={v.id} className="align-top hover:bg-slate-50">
                <Td>{formatDay(v.date)}</Td>
                <Td>
                  <Link
                    href={`/admin/accounts/vouchers/${v.id}`}
                    className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                  >
                    {v.number}
                  </Link>
                  <span className="mt-0.5 flex flex-wrap gap-1">
                    <Badge>{VOUCHER_TYPE_LABELS[v.type]}</Badge>
                    {v.reversalOf ? <Badge tone="amber">Reversal</Badge> : null}
                    {v.reversedBy ? <Badge tone="red">Reversed</Badge> : null}
                  </span>
                </Td>
                <Td className="text-xs">
                  {v.lines
                    .filter((l) => l.debitPaise)
                    .map((l) => l.ledgerName)
                    .join(', ')}
                </Td>
                <Td className="text-xs">
                  {v.lines
                    .filter((l) => l.creditPaise)
                    .map((l) => l.ledgerName)
                    .join(', ')}
                </Td>
                <Td className="max-w-xs text-xs">{v.narration}</Td>
                <Td className="text-right tabular-nums">{formatInr(v.totalPaise)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {vouchers.length ? (
        <p className="text-sm text-slate-600">
          {vouchers.length} voucher{vouchers.length === 1 ? '' : 's'} · {formatInr(total)}
        </p>
      ) : null}
    </div>
  );
}
