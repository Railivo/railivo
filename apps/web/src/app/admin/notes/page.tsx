import { formatInr, NOTE_KIND_LABELS, type NoteListItem } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, EmptyState, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDay } from '@/lib/dates';
import { fyOptions, resolveFy } from '@/lib/fy';

export const metadata: Metadata = { title: 'Credit and debit notes' };

export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ fy?: string }>;
}) {
  const { fy } = await searchParams;
  const year = resolveFy(fy);
  const notes = await adminFetch<NoteListItem[]>(`/notes${year ? `?fy=${year}` : ''}`);
  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Credit and debit notes"
        description="Corrections to what customers owe on bilties after they were issued. To make one, open the bilty and choose “Credit / debit note”."
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {[...fyOptions(), { value: 'all', label: 'All years' }].map((o) => {
          const on = (fy === 'all' ? 'all' : year) === o.value;
          return (
            <Link
              key={o.value}
              href={`/admin/notes?fy=${o.value}`}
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
      {notes.length === 0 ? (
        <EmptyState title="No notes in this year">
          Open a bilty and choose “Credit / debit note” when a customer was overcharged or
          undercharged.
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Note no.</Th>
              <Th>Date</Th>
              <Th>Bilty</Th>
              <Th>Customer</Th>
              <Th>Reason</Th>
              <Th className="text-right">Amount</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {notes.map((n) => (
              <tr key={n.id} className="hover:bg-slate-50">
                <Td>
                  <Link
                    href={`/admin/notes/${n.id}`}
                    className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                  >
                    {n.number}
                  </Link>
                  <span className="block text-xs text-slate-500">{NOTE_KIND_LABELS[n.kind]}</span>
                </Td>
                <Td>{formatDay(n.noteDate)}</Td>
                <Td>
                  <Link
                    href={`/admin/bilties/${n.biltyId}`}
                    className="font-mono text-xs hover:underline"
                  >
                    {n.biltyNumber}
                  </Link>
                </Td>
                <Td>{n.partyName}</Td>
                <Td className="max-w-xs truncate text-xs">{n.reason}</Td>
                <Td
                  className={`text-right tabular-nums ${n.cancelled ? 'text-slate-400 line-through' : ''}`}
                >
                  {n.kind === 'CREDIT' ? '−' : '+'}
                  {formatInr(n.totalPaise)}
                </Td>
                <Td>
                  {n.cancelled ? (
                    <Badge tone="red">Cancelled</Badge>
                  ) : (
                    <Badge tone={n.kind === 'CREDIT' ? 'green' : 'amber'}>Active</Badge>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
