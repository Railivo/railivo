import { can, paiseToRupeesInput, type WalletDto, type WalletHolder } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Card, PageHeader } from '@/components/ui';
import { WalletStatement } from '@/components/wallet-statement';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';
import { CancelEntryForm, CreditForm, MoneyForm } from '../../wallet-forms';

export const metadata: Metadata = { title: 'Wallet' };

/** One agent's or customer's wallet: add money, give it back, credit, entries (0067). */
export default async function WalletPage({
  params,
}: {
  params: Promise<{ holder: string; holderId: string }>;
}) {
  const [{ holder, holderId }, { user }] = await Promise.all([params, requireAdminUser()]);
  if (holder !== 'PARTY' && holder !== 'AGENT') notFound();
  const w = await adminFetch<WalletDto>(`/wallets/${holder}/${holderId}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const who = { holder: holder as WalletHolder, holderId };
  const canEdit = can(user.permissions, 'accounts', 'EDIT');
  const canFull = can(user.permissions, 'accounts', 'FULL');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={`${w.name}'s wallet`}
        description={
          holder === 'AGENT'
            ? 'Money this agent keeps with you. It stands against the To Pay cash they hold, and their credit is how much they may hold beyond it.'
            : 'Money this customer keeps with you, to pay for their bilties. Their credit is how far below zero it may go.'
        }
        back={{ href: '/admin/wallets', label: 'Wallets' }}
      />
      <WalletStatement
        w={w}
        action={
          canFull
            ? (e) => (e.kind === 'SPEND' ? null : <CancelEntryForm who={who} id={e.id} />)
            : undefined
        }
      />
      {canEdit ? (
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold text-slate-900">Add money</h2>
          <MoneyForm who={who} kind="TOPUP" today={today} />
          <details>
            <summary className="cursor-pointer text-sm font-medium text-brand-700">
              Give money back
            </summary>
            <div className="mt-3">
              <MoneyForm who={who} kind="REFUND" today={today} />
            </div>
          </details>
        </Card>
      ) : null}
      {canFull ? (
        <Card className="p-5">
          <CreditForm
            who={who}
            current={w.creditLimitPaise ? paiseToRupeesInput(w.creditLimitPaise) : ''}
          />
        </Card>
      ) : null}
    </div>
  );
}
