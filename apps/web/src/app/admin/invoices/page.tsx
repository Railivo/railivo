import {
  formatInr,
  INVOICE_STATUS_LABELS,
  INVOICE_STATUSES,
  type InvoiceListItem,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDay } from '@/lib/dates';
import { fyOptions, resolveFy } from '@/lib/fy';
import { userCan } from '@/lib/session';
import { InvoiceStatusBadge } from './status-badge';

export const metadata: Metadata = { title: 'Bills' };

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; fy?: string }>;
}) {
  const { status, fy } = await searchParams;
  const year = resolveFy(fy);
  const query = new URLSearchParams();
  if (status) query.set('status', status);
  if (year) query.set('fy', year);
  const [invoices, canEdit] = await Promise.all([
    adminFetch<InvoiceListItem[]>(`/invoices?${query}`),
    userCan('deliveries', 'EDIT'),
  ]);
  const due = invoices.reduce((s, i) => s + i.duePaise, 0);
  const link = (next: { status?: string; fy?: string }) => {
    const q = new URLSearchParams();
    const st = 'status' in next ? next.status : status;
    const y = 'fy' in next ? next.fy : fy;
    if (st) q.set('status', st);
    if (y) q.set('fy', y);
    return q.size ? `/admin/invoices?${q}` : '/admin/invoices';
  };
  const chip = (href: string, on: boolean, label: string) => (
    <Link
      key={label}
      href={href}
      aria-current={on ? 'page' : undefined}
      className={`rounded-full px-3 py-1 text-sm font-medium ${
        on ? 'bg-ink text-white shadow-float' : 'bg-white text-slate-700 shadow-soft hover:text-ink'
      }`}
    >
      {label}
    </Link>
  );

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Bills"
        description="GST bills to customers for their bilties: credit (TBB) customers each cycle, and anyone who asks for an invoice for Paid or To Pay bilties."
        actions={
          canEdit ? (
            <LinkButton
              href="/admin/invoices/new"
              hint="Choose a customer and period, tick one or more of their bilties that are not billed yet, and make one numbered GST bill."
            >
              New bill
            </LinkButton>
          ) : null
        }
      />
      <div className="mb-2 flex flex-wrap gap-2">
        {[...fyOptions(), { value: 'all', label: 'All years' }].map((o) =>
          chip(link({ fy: o.value }), (fy === 'all' ? 'all' : year) === o.value, o.label),
        )}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {chip(link({ status: undefined }), !status, 'All')}
        {INVOICE_STATUSES.map((s) =>
          chip(link({ status: s }), status === s, INVOICE_STATUS_LABELS[s]),
        )}
      </div>
      {invoices.length === 0 ? (
        <EmptyState title="No bills yet">
          Make a GST bill for any saved customer: a credit (TBB) customer's month, or one or more
          Paid or To Pay bilties when a customer asks for an invoice.
        </EmptyState>
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Bill no.</Th>
                <Th>Customer</Th>
                <Th>Date</Th>
                <Th>Due</Th>
                <Th className="text-right">Bilties</Th>
                <Th className="text-right">Billed</Th>
                <Th className="text-right">Still due</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.id} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/admin/invoices/${i.id}`}
                      className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                    >
                      {i.number}
                    </Link>
                  </Td>
                  <Td>{i.partyName}</Td>
                  <Td>{formatDay(i.invoiceDate)}</Td>
                  <Td className={i.overdue ? 'font-semibold text-red-700' : ''}>
                    {formatDay(i.dueDate)}
                  </Td>
                  <Td className="text-right tabular-nums">{i.bilties}</Td>
                  <Td className="text-right tabular-nums">{formatInr(i.billedPaise)}</Td>
                  <Td className="text-right font-semibold tabular-nums">
                    {i.duePaise ? formatInr(i.duePaise) : '–'}
                  </Td>
                  <Td>
                    <InvoiceStatusBadge status={i.status} overdue={i.overdue} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {due ? (
            <p className="mt-3 text-sm text-slate-600">
              Customers still owe <strong>{formatInr(due)}</strong> on these bills.
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
