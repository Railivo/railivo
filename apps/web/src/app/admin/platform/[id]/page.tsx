import { type PlatformTenantDto, paiseToRupeesInput, type TenantWalletDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { TenantWalletStatement } from '@/components/tenant-wallet-statement';
import { Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { CancelTenantEntryForm, TenantCreditForm, TenantEntryForm } from '../wallet-forms';

export const metadata: Metadata = { title: 'Company wallet' };

/** One company's wallet with the platform: what it paid, what it was charged (decision 0073). */
export default async function TenantWalletPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [tenants, w] = await Promise.all([
    adminFetch<PlatformTenantDto[]>('/platform/tenants'),
    adminFetch<TenantWalletDto>(`/platform/tenants/${id}/wallet`).catch(() => null),
  ]);
  const t = tenants.find((x) => x.id === id);
  if (!t || !w) notFound();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={`${t.name}'s wallet`}
        description="Money this company paid you for Railivo, and its monthly charges: the plan fee and any extra bilties, charged on the 1st for the month before."
        back={{ href: '/admin/platform', label: 'Companies' }}
      />
      <TenantWalletStatement
        w={w}
        action={(e) => <CancelTenantEntryForm tenantId={id} id={e.id} />}
      />
      <Card className="space-y-3 p-5">
        <h2 className="font-semibold text-slate-900">Record money or a correction</h2>
        <TenantEntryForm tenantId={id} today={today} />
      </Card>
      <Card className="p-5">
        <TenantCreditForm
          tenantId={id}
          current={w.creditLimitPaise ? paiseToRupeesInput(w.creditLimitPaise) : ''}
        />
      </Card>
    </div>
  );
}
