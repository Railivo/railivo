import { type BiltyNoteDto, can, formatInr, NOTE_KIND_LABELS } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge, Card, LinkButton, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import { requireAdminUser } from '@/lib/session';
import { CancelNoteForm } from '../note-forms';

export const metadata: Metadata = { title: 'Credit or debit note' };

export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { user }] = await Promise.all([params, requireAdminUser()]);
  const n = await adminFetch<BiltyNoteDto>(`/notes/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const credit = n.kind === 'CREDIT';
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={n.number}
        description={`${NOTE_KIND_LABELS[n.kind]} · ${n.party.name} · ${formatDay(n.noteDate)}`}
        back={{ href: '/admin/notes', label: 'Credit and debit notes' }}
        actions={
          <>
            {n.cancelledAt ? (
              <Badge tone="red">Cancelled</Badge>
            ) : (
              <Badge tone={credit ? 'green' : 'amber'}>Active</Badge>
            )}
            <LinkButton
              href={`/print/note/${id}`}
              target="_blank"
              hint="Opens the note on A4 with your letterhead, to print or save as PDF for the customer."
            >
              Print / PDF
            </LinkButton>
          </>
        }
      />
      {n.cancelledAt ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          Cancelled on {new Date(n.cancelledAt).toLocaleString('en-IN')}: {n.cancelReason}
        </p>
      ) : null}
      <div className="grid gap-6 md:grid-cols-[1fr_18rem]">
        <Card className="p-5 text-sm">
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <Item label="Bilty">
              <Link
                href={`/admin/bilties/${n.bilty.id}`}
                className="font-mono text-xs font-semibold text-brand-700 hover:underline"
              >
                {n.bilty.number}
              </Link>
              <span className="block text-xs text-slate-500">
                {formatDay(n.bilty.biltyDate)} · {n.bilty.route} ·{' '}
                {formatInr(n.bilty.grandTotalPaise)}
              </span>
            </Item>
            <Item label="Bill">
              {n.invoice ? (
                <Link
                  href={`/admin/invoices/${n.invoice.id}`}
                  className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                >
                  {n.invoice.number}
                </Link>
              ) : (
                'Not on a bill'
              )}
            </Item>
            <Item label="Issued to">
              {n.party.name}
              <span className="block text-xs text-slate-500">GSTIN {n.party.gstin ?? '—'}</span>
            </Item>
            <Item label="Made by">
              {n.createdByName ?? '–'}
              <span className="block text-xs text-slate-500">
                {new Date(n.createdAt).toLocaleString('en-IN')}
              </span>
            </Item>
            <div className="sm:col-span-2">
              <Item label="Reason">{n.reason}</Item>
            </div>
          </dl>
        </Card>
        <Card className="space-y-2 p-5 text-sm">
          <Row label="Amount" paise={n.taxablePaise} />
          {n.igstPaise ? <Row label="IGST" paise={n.igstPaise} /> : null}
          {n.cgstPaise ? <Row label="CGST" paise={n.cgstPaise} /> : null}
          {n.sgstPaise ? <Row label="SGST" paise={n.sgstPaise} /> : null}
          {n.utgstPaise ? <Row label="UTGST" paise={n.utgstPaise} /> : null}
          <div className="flex justify-between border-t border-slate-200 pt-2 font-bold">
            <span>{credit ? 'Customer owes less' : 'Customer owes more'}</span>
            <span className="tabular-nums">{formatInr(n.totalPaise)}</span>
          </div>
        </Card>
      </div>
      {!n.cancelledAt && can(user.permissions, 'deliveries', 'FULL') ? (
        <CancelNoteForm id={id} />
      ) : null}
    </div>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

function Row({ label, paise }: { label: string; paise: number }) {
  return (
    <div className="flex justify-between">
      <span className="text-slate-600">{label}</span>
      <span className="tabular-nums">{formatInr(paise)}</span>
    </div>
  );
}
