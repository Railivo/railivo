import {
  formatInr,
  PAYMENT_MODE_LABELS,
  type PaymentMode,
  TENANT_ENTRY_KIND_LABELS,
  type TenantWalletDto,
} from '@railivo/shared';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui';
import { formatDay } from '@/lib/dates';

/** A company's wallet with the platform (decision 0073), for the platform and the company. */
export function TenantWalletStatement({
  w,
  action,
}: {
  w: TenantWalletDto;
  action?: (entry: TenantWalletDto['entries'][number]) => ReactNode;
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
          <p className="text-sm text-slate-500">Credit allowed</p>
          <p className="text-lg font-semibold tabular-nums">
            {w.creditLimitPaise ? formatInr(w.creditLimitPaise) : 'None'}
          </p>
        </div>
        <div>
          <p className="text-sm text-slate-500">Standing</p>
          <p className={`text-lg font-semibold ${w.overdue ? 'text-red-700' : 'text-rail'}`}>
            {w.overdue ? 'Payment due' : 'In order'}
          </p>
        </div>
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
                    {TENANT_ENTRY_KIND_LABELS[e.kind]}
                  </span>
                  <span className="block text-xs text-slate-500">
                    {formatDay(e.entryDate)}
                    {e.mode ? ` · ${PAYMENT_MODE_LABELS[e.mode as PaymentMode]}` : ''}
                    {e.reference ? ` · ${e.reference}` : ''}
                    {e.invoice ? ` · invoice ${e.invoice.number}` : ''}
                    {e.note ? ` · ${e.note}` : ''}
                    {e.cancelledAt ? ' · Cancelled' : ''}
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
