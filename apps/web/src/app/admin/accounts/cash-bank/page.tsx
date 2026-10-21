import type { LedgerDto } from '@railivo/shared';
import { Landmark, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, EmptyState, LinkButton, PageHeader } from '@/components/ui';
import { drCr } from '@/lib/accounts';
import { adminFetch } from '@/lib/admin';
import { userCan } from '@/lib/session';

export const metadata: Metadata = { title: 'Cash and bank' };

/** Cash in hand and each bank account, each opening its own book. */
export default async function CashBankPage() {
  const [ledgers, canEdit] = await Promise.all([
    adminFetch<LedgerDto[]>('/accounts/ledgers'),
    userCan('accounts', 'EDIT'),
  ]);
  const money = ledgers.filter((l) => (l.group === 'CASH' || l.group === 'BANK') && l.isActive);
  const total = money.reduce((s, l) => s + l.balancePaise, 0);

  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader
        title="Cash and bank"
        description={`Money in hand and in the bank: ${drCr(total)} in all. Open one for its cash book or bank book.`}
        actions={
          canEdit ? (
            <>
              <LinkButton
                href="/admin/accounts/new?type=CONTRA"
                variant="secondary"
                hint="Cash deposited into the bank, withdrawn from it, or moved between bank accounts."
              >
                Cash ↔ bank
              </LinkButton>
              <LinkButton
                href="/admin/accounts/ledgers"
                variant="secondary"
                hint="Add a bank account as a ledger in the Bank accounts group."
              >
                Add bank account
              </LinkButton>
            </>
          ) : null
        }
      />
      {money.length === 0 ? (
        <EmptyState title="No cash or bank ledgers">
          Add your bank accounts under Ledgers.
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {money.map((l) => (
            <Link key={l.id} href={`/admin/accounts/ledgers/${l.id}`}>
              <Card className="h-full p-5 transition hover:shadow-float">
                <p className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                  {l.group === 'CASH' ? (
                    <Wallet className="size-4" aria-hidden />
                  ) : (
                    <Landmark className="size-4" aria-hidden />
                  )}
                  {l.name}
                </p>
                <p className="mt-2 text-2xl font-bold tabular-nums">{drCr(l.balancePaise)}</p>
                {l.group === 'BANK' && (l.bankName || l.bankAccountNumber) ? (
                  <p className="mt-1 text-xs text-slate-500">
                    {[l.bankName, l.bankAccountNumber ? `A/C ${l.bankAccountNumber}` : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                ) : null}
                <p className="mt-2 text-xs font-medium text-brand-700">
                  {l.group === 'CASH' ? 'Cash book →' : 'Bank book and reconciliation →'}
                </p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
