import { LEDGER_GROUP_LABELS, LEDGER_GROUPS, type LedgerDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, PageHeader, Table, Td, Th } from '@/components/ui';
import { drCr } from '@/lib/accounts';
import { adminFetch } from '@/lib/admin';
import { userCan } from '@/lib/session';
import { LedgerForm } from './ledger-form';

export const metadata: Metadata = { title: 'Ledgers' };

/** All ledgers by group, with their balance today. */
export default async function LedgersPage() {
  const [ledgers, canEdit] = await Promise.all([
    adminFetch<LedgerDto[]>('/accounts/ledgers'),
    userCan('accounts', 'EDIT'),
  ]);
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Ledgers"
        description="Every account in your books. Customers, agents and leaseholders get their ledger the first time they appear on a voucher."
      />
      <Table>
        <thead>
          <tr>
            <Th>Ledger</Th>
            <Th className="text-right">Balance today</Th>
          </tr>
        </thead>
        <tbody>
          {LEDGER_GROUPS.flatMap((g) => {
            const inGroup = ledgers.filter((l) => l.group === g);
            if (!inGroup.length) return [];
            return [
              <tr key={g} className="bg-slate-50">
                <Td className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {LEDGER_GROUP_LABELS[g]}
                </Td>
                <Td className="text-right text-xs font-semibold tabular-nums text-slate-500">
                  {drCr(inGroup.reduce((s, l) => s + l.balancePaise, 0))}
                </Td>
              </tr>,
              ...inGroup.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/admin/accounts/ledgers/${l.id}`}
                      className="font-medium text-brand-700 hover:underline"
                    >
                      {l.name}
                    </Link>{' '}
                    {l.isActive ? null : <Badge>Not in use</Badge>}
                  </Td>
                  <Td className="text-right tabular-nums">{drCr(l.balancePaise)}</Td>
                </tr>
              )),
            ];
          })}
        </tbody>
      </Table>
      {canEdit ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Add a ledger
          </h2>
          <p className="text-sm text-slate-600">
            For a bank account, an expense or income head, a loan, or anything else. Customers and
            suppliers come from their records.
          </p>
          <LedgerForm />
        </section>
      ) : null}
    </div>
  );
}
