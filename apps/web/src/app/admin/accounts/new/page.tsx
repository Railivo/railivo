import { type LedgerOption, MANUAL_VOUCHER_TYPES, type ManualVoucherType } from '@railivo/shared';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { requirePermission } from '@/lib/session';
import { VoucherForm } from './voucher-form';

export const metadata: Metadata = { title: 'New voucher' };

export default async function NewVoucherPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  await requirePermission(['accounts', 'EDIT']);
  const { type } = await searchParams;
  const options = await adminFetch<LedgerOption[]>('/accounts/ledger-options');
  const initial = MANUAL_VOUCHER_TYPES.includes(type as ManualVoucherType)
    ? (type as ManualVoucherType)
    : 'RECEIPT';
  return (
    <div className="max-w-4xl">
      <PageHeader
        title="New voucher"
        description="Record money in or out, an expense, cash to bank, or a journal entry. Customers, agents and leaseholders appear as ledgers."
        back={{ href: '/admin/accounts', label: 'Day book' }}
      />
      <VoucherForm options={options} initialType={initial} />
    </div>
  );
}
