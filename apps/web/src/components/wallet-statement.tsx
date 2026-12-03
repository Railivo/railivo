import {
  formatInr,
  PAYMENT_MODE_LABELS,
  WALLET_ENTRY_KIND_LABELS,
  type WalletDto,
} from '@railivo/shared';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui';
import { formatDay } from '@/lib/dates';

/** A wallet's balance and entries, as the office, the customer and the agent see it (0067). */
export function WalletStatement({
  w,
  action,
}: {
  w: WalletDto;
  /** Something to show beside an entry, e.g. the office's cancel form. */
  action?: (entry: WalletDto['entries'][number]) => ReactNode;
}) {
  return (
    <div className="space-y-4">
      <Card className="grid gap-4 p-5 sm:grid-cols-3">
        <div>
          <p className="text-sm text-slate-500">Balance</p>
          <p
            className={`text-2xl font-bold tabular-nums ${w.balancePaise < 0 ? 'text-red-700' : 'text-slate-900'}`}
          >
            {formatInr(w.balancePaise)}
          </p>
        </div>
        <div>
          <p className="text-sm text-slate-500">
            {w.agent ? 'To Pay credit limit' : 'Credit allowed'}
          </p>
          <p className="text-lg font-semibold tabular-nums">
            {w.creditLimitPaise !== null
              ? formatInr(w.creditLimitPaise)
              : w.agent
                ? 'No limit'
                : 'None'}
          </p>
        </div>
        {w.agent ? (
          <div>
            <p className="text-sm text-slate-500">To Pay cash held</p>
            <p className="text-lg font-semibold tabular-nums">{formatInr(w.agent.heldPaise)}</p>
            <p
              className={`text-xs ${w.agent.roomPaise !== null && w.agent.roomPaise <= 0 ? 'font-semibold text-red-700' : 'text-slate-500'}`}
            >
              {w.agent.roomPaise === null
                ? 'No limit on what can be held'
                : w.agent.roomPaise > 0
                  ? `${formatInr(w.agent.roomPaise)} more can be collected`
                  : 'Limit reached: send money to the office'}
            </p>
          </div>
        ) : (
          <div>
            <p className="text-sm text-slate-500">Can still be spent</p>
            <p className="text-lg font-semibold tabular-nums">{formatInr(w.availablePaise)}</p>
          </div>
        )}
      </Card>
      <section>
        <h2 className="mb-2 font-semibold text-slate-900">Entries</h2>
        {w.entries.length === 0 ? (
          <p className="text-sm text-slate-500">Nothing yet.</p>
        ) : (
          <Card className="divide-y divide-slate-100">
            {w.entries.map((e) => (
              <div
                key={e.id}
                className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm ${e.cancelledAt ? 'opacity-60' : ''}`}
              >
                <span>
                  <span className="font-medium text-slate-900">
                    {WALLET_ENTRY_KIND_LABELS[e.kind]}
                    {e.bilty ? ` · ${e.bilty.number}` : ''}
                  </span>
                  <span className="block text-xs text-slate-500">
                    {formatDay(e.entryDate)}
                    {e.mode ? ` · ${PAYMENT_MODE_LABELS[e.mode]}` : ''}
                    {e.reference ? ` · ${e.reference}` : ''}
                    {e.note ? ` · ${e.note}` : ''}
                    {e.cancelledAt ? ` · Cancelled: ${e.cancelReason}` : ''}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <span
                    className={`font-semibold tabular-nums ${e.amountPaise < 0 ? 'text-red-700' : 'text-rail'} ${e.cancelledAt ? 'line-through' : ''}`}
                  >
                    {e.amountPaise > 0 ? '+' : '−'}
                    {formatInr(Math.abs(e.amountPaise))}
                  </span>
                  {!e.cancelledAt && action ? action(e) : null}
                </span>
              </div>
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}
