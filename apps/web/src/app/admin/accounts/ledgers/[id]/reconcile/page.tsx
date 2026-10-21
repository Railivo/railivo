import { formatInr, type ReconciliationDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { buttonClass, Card, EmptyState, PageHeader, Table, Td, Th } from '@/components/ui';
import { drCr } from '@/lib/accounts';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import { userCan } from '@/lib/session';
import { ClearRow } from './clear-row';

export const metadata: Metadata = { title: 'Bank reconciliation' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const field =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

/**
 * Matching the books with the bank statement: tick off each entry the statement shows; what is
 * left explains the difference (cheques not yet cleared, deposits in transit).
 */
export default async function ReconcilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ asOn?: string }>;
}) {
  const [{ id }, s] = await Promise.all([params, searchParams]);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const asOn = s.asOn && DATE.test(s.asOn) ? s.asOn : today;
  const [rec, canEdit] = await Promise.all([
    adminFetch<ReconciliationDto>(`/accounts/ledgers/${id}/reconciliation?asOn=${asOn}`).catch(
      (error) => {
        if (error instanceof ApiError && [400, 404].includes(error.status)) notFound();
        throw error;
      },
    ),
    userCan('accounts', 'EDIT'),
  ]);
  const difference = rec.bookBalancePaise - rec.bankBalancePaise;

  return (
    <div className="max-w-6xl space-y-5">
      <PageHeader
        title={`Reconcile ${rec.ledger.name}`}
        description="Open your bank statement and mark each entry it shows, with the date it shows. Whatever is left unmarked explains the difference."
        back={{ href: `/admin/accounts/ledgers/${id}`, label: 'Bank book' }}
      />
      <Card className="p-4">
        <form className="flex flex-wrap items-end gap-3">
          <label className="block text-sm font-medium text-slate-700">
            Statement date
            <input type="date" name="asOn" defaultValue={asOn} className={field} />
          </label>
          <button type="submit" className={buttonClass('primary')}>
            Show
          </button>
        </form>
      </Card>
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            As per books
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{drCr(rec.bookBalancePaise)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Should show in bank
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{drCr(rec.bankBalancePaise)}</p>
          <p className="text-xs text-slate-500">Compare with the statement’s balance</p>
        </Card>
        <Card className={`p-4 ${difference ? 'border-amber-200' : ''}`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Not in bank yet
          </p>
          <p
            className={`mt-1 text-2xl font-bold tabular-nums ${difference ? 'text-amber-700' : 'text-rail'}`}
          >
            {difference ? drCr(difference) : 'Matched'}
          </p>
        </Card>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Not in the bank statement yet ({rec.uncleared.length})
        </h2>
        {rec.uncleared.length === 0 ? (
          <EmptyState title="Every entry is in the bank" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Voucher</Th>
                <Th>Narration</Th>
                <Th className="text-right">Deposit</Th>
                <Th className="text-right">Withdrawal</Th>
                <Th className="text-right">Date in bank</Th>
              </tr>
            </thead>
            <tbody>
              {rec.uncleared.map((l) => (
                <tr key={l.lineId} className="align-top">
                  <Td>{formatDay(l.date)}</Td>
                  <Td>
                    <Link
                      href={`/admin/accounts/vouchers/${l.voucherId}`}
                      className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                    >
                      {l.number}
                    </Link>
                    {l.reference ? (
                      <span className="block text-xs text-slate-500">{l.reference}</span>
                    ) : null}
                  </Td>
                  <Td className="max-w-xs text-xs">{l.narration}</Td>
                  <Td className="text-right tabular-nums">
                    {l.debitPaise ? formatInr(l.debitPaise) : ''}
                  </Td>
                  <Td className="text-right tabular-nums">
                    {l.creditPaise ? formatInr(l.creditPaise) : ''}
                  </Td>
                  <Td>
                    <ClearRow
                      lineId={l.lineId}
                      ledgerId={id}
                      date={l.date}
                      clearedOn={null}
                      canEdit={canEdit}
                    />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      {rec.cleared.length ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Marked in the last month
          </h2>
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Voucher</Th>
                <Th>Narration</Th>
                <Th className="text-right">Amount</Th>
                <Th className="text-right">In bank on</Th>
              </tr>
            </thead>
            <tbody>
              {rec.cleared.map((l) => (
                <tr key={l.lineId} className="align-top">
                  <Td>{formatDay(l.date)}</Td>
                  <Td className="font-mono text-xs">{l.number}</Td>
                  <Td className="max-w-xs text-xs">{l.narration}</Td>
                  <Td className="text-right tabular-nums">
                    {l.debitPaise ? `+${formatInr(l.debitPaise)}` : `−${formatInr(l.creditPaise)}`}
                  </Td>
                  <Td>
                    <ClearRow
                      lineId={l.lineId}
                      ledgerId={id}
                      date={l.date}
                      clearedOn={l.clearedOn}
                      canEdit={canEdit}
                    />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      ) : null}
    </div>
  );
}
