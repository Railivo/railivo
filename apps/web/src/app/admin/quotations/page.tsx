import {
  QUOTATION_STATE_LABELS,
  type QuotationListItem,
  TRANSPORT_MODE_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDay } from '@/lib/dates';
import { fyOptions, resolveFy } from '@/lib/fy';
import { userCan } from '@/lib/session';

export const metadata: Metadata = { title: 'Quotations' };

export default async function QuotationsPage({
  searchParams,
}: {
  searchParams: Promise<{ fy?: string }>;
}) {
  const { fy } = await searchParams;
  const year = resolveFy(fy);
  const [rows, canEdit] = await Promise.all([
    adminFetch<QuotationListItem[]>(`/quotations${year ? `?fy=${year}` : ''}`),
    userCan('bilties', 'EDIT'),
  ]);
  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Quotations"
        description="Rates offered to customers. Accepted quotations become bilties at the agreed rate."
        actions={
          canEdit ? <LinkButton href="/admin/quotations/new">New quotation</LinkButton> : null
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {[...fyOptions(), { value: 'all', label: 'All years' }].map((o) => {
          const on = (fy === 'all' ? 'all' : year) === o.value;
          return (
            <Link
              key={o.value}
              href={`/admin/quotations?fy=${o.value}`}
              aria-current={on ? 'page' : undefined}
              className={`rounded-full px-3 py-1 text-sm font-medium ${
                on
                  ? 'bg-ink text-white shadow-float'
                  : 'bg-white text-slate-700 shadow-soft hover:text-ink'
              }`}
            >
              {o.label}
            </Link>
          );
        })}
      </div>
      {rows.length === 0 ? (
        <EmptyState title="No quotations yet">
          Quote a customer their rates, then send it by WhatsApp.
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Quotation no.</Th>
              <Th>Customer</Th>
              <Th>Routes</Th>
              <Th>Date</Th>
              <Th>Valid until</Th>
              <Th className="text-right">Bilties</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((q) => (
              <tr key={q.id} className="hover:bg-slate-50">
                <Td>
                  <Link
                    href={`/admin/quotations/${q.id}`}
                    className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                  >
                    {q.number}
                  </Link>
                </Td>
                <Td>{q.customerName}</Td>
                <Td className="max-w-xs truncate text-xs">
                  {TRANSPORT_MODE_LABELS[q.mode]} · {q.routes}
                </Td>
                <Td>{formatDay(q.quoteDate)}</Td>
                <Td>{formatDay(q.validUntil)}</Td>
                <Td className="text-right tabular-nums">{q.biltyCount}</Td>
                <Td>
                  <Badge
                    tone={
                      q.state === 'ACCEPTED'
                        ? 'green'
                        : q.state === 'DECLINED' || q.state === 'EXPIRED'
                          ? 'red'
                          : 'amber'
                    }
                  >
                    {QUOTATION_STATE_LABELS[q.state]}
                  </Badge>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
