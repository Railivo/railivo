import { formatInr, type SubscriptionInvoiceDto } from '@railivo/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge, Card } from '@/components/ui';
import { formatDay } from '@/lib/dates';

/** Railivo's monthly tax invoices to a company (decision 0077). */
export function SubscriptionInvoices({
  invoices,
  action,
}: {
  invoices: SubscriptionInvoiceDto[];
  /** Something beside an invoice, e.g. the platform's cancel form. */
  action?: (invoice: SubscriptionInvoiceDto) => ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-2 font-semibold text-slate-900">Tax invoices</h2>
      {invoices.length === 0 ? (
        <p className="text-sm text-slate-500">
          None yet. A month is invoiced on the 1st of the next.
        </p>
      ) : (
        <Card className="divide-y divide-slate-100">
          {invoices.map((i) => (
            <div
              key={i.id}
              className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm ${i.cancelledAt ? 'opacity-60' : ''}`}
            >
              <span>
                <Link
                  href={`/print/subscription-invoice/${i.id}`}
                  target="_blank"
                  className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                >
                  {i.number}
                </Link>
                <span className="block text-xs text-slate-500">
                  {i.month} · {formatDay(i.invoiceDate)} · {formatInr(i.taxablePaise)} + GST{' '}
                  {formatInr(i.totalTaxPaise)}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="font-semibold tabular-nums">{formatInr(i.totalPaise)}</span>
                {i.cancelledAt ? <Badge tone="red">Cancelled</Badge> : action ? action(i) : null}
              </span>
            </div>
          ))}
        </Card>
      )}
    </section>
  );
}
