import { formatInr, type InvoiceListItem } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, EmptyState, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDay } from '@/lib/dates';

export const metadata: Metadata = { title: 'Bills' };

/** The customer's GST bills (decision 0046), newest first, with what is still due. */
export default async function PortalBills() {
  const bills = await adminFetch<InvoiceListItem[]>('/portal/bills');
  const due = bills.reduce((s, b) => s + b.duePaise, 0);
  return (
    <div>
      <PageHeader
        title="Bills"
        description={
          due ? `${formatInr(due)} due across your bills.` : 'Bills for your credit bookings.'
        }
      />
      {bills.length ? (
        <ul className="space-y-2">
          {bills.map((b) => (
            <li key={b.id}>
              <Link
                href={`/portal/bills/${b.id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-soft transition hover:shadow-float"
              >
                <span>
                  <span className="block font-mono text-sm font-semibold text-ink">{b.number}</span>
                  <span className="text-xs text-slate-500">
                    {formatDay(b.invoiceDate)} · {b.bilties} {b.bilties === 1 ? 'bilty' : 'bilties'}{' '}
                    · due by {formatDay(b.dueDate)}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="font-semibold text-ink tabular-nums">
                    {formatInr(b.billedPaise)}
                  </span>
                  {b.duePaise ? (
                    <Badge tone={b.overdue ? 'red' : 'amber'}>
                      {b.overdue ? 'Overdue' : 'Due'} {formatInr(b.duePaise)}
                    </Badge>
                  ) : (
                    <Badge tone="green">Paid</Badge>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No bills yet">
          When the office bills your credit bookings, the bills appear here to view and print.
        </EmptyState>
      )}
    </div>
  );
}
