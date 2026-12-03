import {
  type AgentDto,
  formatInr,
  type PartyDto,
  WALLET_HOLDER_LABELS,
  type WalletSummaryDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, EmptyState, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { OpenWallet } from './open-wallet';

export const metadata: Metadata = { title: 'Wallets' };

/** Every agent's and customer's wallet, and opening a new one (decision 0067). */
export default async function WalletsPage() {
  const [wallets, agents, parties] = await Promise.all([
    adminFetch<WalletSummaryDto[]>('/wallets'),
    adminFetch<AgentDto[]>('/agents').catch(() => [] as AgentDto[]),
    adminFetch<PartyDto[]>('/parties').catch(() => [] as PartyDto[]),
  ]);
  const held = wallets.reduce((s, w) => s + Math.max(0, w.balancePaise), 0);
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Wallets"
        description={`Money agents and customers keep with you, and the credit you allow them. ${formatInr(held)} held in all.`}
      />
      <Card className="p-5">
        <OpenWallet
          agents={agents.map((a) => ({ id: a.id, name: a.name }))}
          parties={parties.map((p) => ({ id: p.id, name: p.name }))}
        />
      </Card>
      {wallets.length === 0 ? (
        <EmptyState title="No wallets yet">
          Open one above and add money to it; agents and customers see theirs in their own area.
        </EmptyState>
      ) : (
        <Card>
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th className="text-right">Balance</Th>
                <Th className="text-right">Credit allowed</Th>
                <Th className="text-right">Can still spend</Th>
              </tr>
            </thead>
            <tbody>
              {wallets.map((w) => (
                <tr key={`${w.holder}-${w.holderId}`}>
                  <Td>
                    <Link
                      href={`/admin/wallets/${w.holder}/${w.holderId}`}
                      className="font-medium text-brand-700 hover:underline"
                    >
                      {w.name}
                    </Link>
                    <span className="block text-xs text-slate-500">
                      {WALLET_HOLDER_LABELS[w.holder]}
                    </span>
                  </Td>
                  <Td
                    className={`text-right tabular-nums ${w.balancePaise < 0 ? 'text-red-700' : ''}`}
                  >
                    {formatInr(w.balancePaise)}
                  </Td>
                  <Td className="text-right tabular-nums">
                    {w.creditLimitPaise ? formatInr(w.creditLimitPaise) : '–'}
                  </Td>
                  <Td className="text-right tabular-nums">{formatInr(w.availablePaise)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}
