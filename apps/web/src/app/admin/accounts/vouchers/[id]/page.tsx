import { formatInr, VOUCHER_TYPE_LABELS, type VoucherDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge, Card, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import { userCan } from '@/lib/session';
import { ReverseVoucherForm } from './reverse-form';

export const metadata: Metadata = { title: 'Voucher' };

const SOURCE_LABELS: Record<string, string> = {
  BILTY: 'a bilty (the sale)',
  BILTY_ADVANCE: 'the advance taken on a bilty',
  COLLECTION: 'a payment received on a bilty',
  REMITTANCE: 'an agent’s remittance',
  LOADING_CHARGE: 'a loading charge',
  LOADING_PAYMENT: 'a payment to a loading agent',
  NOTE: 'a credit or debit note',
};
const SOURCE_LINKS: Record<string, string> = {
  BILTY: '/admin/bilties',
  BILTY_ADVANCE: '/admin/bilties',
  NOTE: '/admin/notes',
};

export default async function VoucherPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  const [v, canReverse] = await Promise.all([
    adminFetch<VoucherDto>(`/accounts/vouchers/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    userCan('accounts', 'FULL'),
  ]);
  const debit = v.lines.reduce((s, l) => s + l.debitPaise, 0);
  const credit = v.lines.reduce((s, l) => s + l.creditPaise, 0);

  return (
    <div className="max-w-4xl space-y-5">
      <PageHeader
        title={v.number}
        description={`${VOUCHER_TYPE_LABELS[v.type]} · ${formatDay(v.date)}${v.reference ? ` · Ref ${v.reference}` : ''}`}
        back={{ href: `/admin/accounts?from=${v.date}&to=${v.date}`, label: 'Day book' }}
        actions={
          <>
            {v.source === 'AUTO' ? <Badge tone="blue">Made by Railivo</Badge> : null}
            {v.reversedBy ? <Badge tone="red">Reversed</Badge> : null}
          </>
        }
      />
      {created ? (
        <p role="status" className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800">
          Voucher {v.number} saved and posted to the ledgers.
        </p>
      ) : null}
      {v.source === 'AUTO' ? (
        <p className="rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-900">
          Made by Railivo from {SOURCE_LABELS[v.sourceType ?? ''] ?? 'an operation'}
          {v.sourceId && SOURCE_LINKS[v.sourceType ?? ''] ? (
            <>
              {' · '}
              <Link
                href={`${SOURCE_LINKS[v.sourceType ?? '']}/${v.sourceId}`}
                className="font-semibold underline"
              >
                open it
              </Link>
            </>
          ) : null}
          . It changes or is reversed when that record changes or is cancelled, never by hand.
        </p>
      ) : null}
      {v.reversalOf ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          This reverses{' '}
          <Link
            href={`/admin/accounts/vouchers/${v.reversalOf.id}`}
            className="font-semibold underline"
          >
            {v.reversalOf.number}
          </Link>
          .
        </p>
      ) : null}
      {v.reversedBy ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          Reversed by{' '}
          <Link
            href={`/admin/accounts/vouchers/${v.reversedBy.id}`}
            className="font-semibold underline"
          >
            {v.reversedBy.number}
          </Link>
          . Both stay in the books and cancel each other out.
        </p>
      ) : null}
      <Table>
        <thead>
          <tr>
            <Th>Ledger</Th>
            <Th className="text-right">Debit</Th>
            <Th className="text-right">Credit</Th>
          </tr>
        </thead>
        <tbody>
          {v.lines.map((l, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a ledger may appear twice on a journal
            <tr key={i}>
              <Td>
                <Link
                  href={`/admin/accounts/ledgers/${l.ledgerId}`}
                  className="font-medium text-brand-700 hover:underline"
                >
                  {l.ledgerName}
                </Link>
              </Td>
              <Td className="text-right tabular-nums">
                {l.debitPaise ? formatInr(l.debitPaise) : ''}
              </Td>
              <Td className="text-right tabular-nums">
                {l.creditPaise ? formatInr(l.creditPaise) : ''}
              </Td>
            </tr>
          ))}
          <tr className="font-semibold">
            <Td>Total</Td>
            <Td className="text-right tabular-nums">{formatInr(debit)}</Td>
            <Td className="text-right tabular-nums">{formatInr(credit)}</Td>
          </tr>
        </tbody>
      </Table>
      <Card className="p-5 text-sm">
        <p className="text-xs text-slate-500">Narration</p>
        <p className="mt-0.5">{v.narration}</p>
        <p className="mt-3 text-xs text-slate-500">
          Entered by {v.createdByName ?? '–'} on {new Date(v.createdAt).toLocaleString('en-IN')}
        </p>
      </Card>
      {canReverse && v.source === 'MANUAL' && !v.reversedBy && !v.reversalOf ? (
        <ReverseVoucherForm id={v.id} date={v.date} />
      ) : null}
    </div>
  );
}
