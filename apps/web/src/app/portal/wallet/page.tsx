import type { WalletDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { WalletStatement } from '@/components/wallet-statement';
import { adminFetch } from '@/lib/admin';

export const metadata: Metadata = { title: 'Wallet' };

/** The customer's own wallet (decision 0067). */
export default async function PortalWalletPage() {
  const w = await adminFetch<WalletDto>('/portal/wallet');
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Wallet"
        description="Money you keep with us to pay for your bilties. To add money, pay the office and they will add it here."
      />
      <WalletStatement w={w} />
    </div>
  );
}
