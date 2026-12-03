import type { WalletDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { WalletStatement } from '@/components/wallet-statement';
import { adminFetch } from '@/lib/admin';

export const metadata: Metadata = { title: 'My wallet' };

/** The agent's own wallet (decision 0067). */
export default async function AgentWalletPage() {
  const w = await adminFetch<WalletDto>('/agent/wallet');
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-slate-900">My wallet</h1>
      <p className="text-sm text-slate-600">
        Money you keep with the office. It stands against the To Pay cash you hold; your credit is
        how much more you may hold before sending money in.
      </p>
      <WalletStatement w={w} />
    </div>
  );
}
