import { type BiltyDto, formatInr, PAYMENT_TYPE_LABELS } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import { requirePermission } from '@/lib/session';
import { NoteForm } from '../note-forms';

export const metadata: Metadata = { title: 'New credit or debit note' };

export default async function NewNotePage({
  searchParams,
}: {
  searchParams: Promise<{ bilty?: string }>;
}) {
  await requirePermission(['deliveries', 'EDIT']);
  const { bilty: biltyId } = await searchParams;
  if (!biltyId || !/^[0-9a-f-]{36}$/i.test(biltyId)) notFound();
  const bilty = await adminFetch<BiltyDto>(`/bilties/${biltyId}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const billed = bilty.billTo === 'CONSIGNOR' ? bilty.consignor : bilty.consignee;
  const t = bilty.totals;

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="New credit or debit note"
        description="Corrects what a customer owes on a bilty after it was issued, with GST, under its own number. The bilty itself stays as issued."
        back={{ href: `/admin/bilties/${bilty.id}`, label: bilty.number }}
      />
      <Card className="grid gap-x-6 gap-y-2 p-5 text-sm sm:grid-cols-4">
        <Info label="Bilty">
          <span className="font-mono text-xs font-semibold">{bilty.number}</span>
          <span className="block text-xs text-slate-500">{formatDay(bilty.biltyDate)}</span>
        </Info>
        <Info label="Issued to">
          {billed.name}
          <span className="block text-xs text-slate-500">
            {PAYMENT_TYPE_LABELS[bilty.paymentType]} · {billed.gstin ?? 'no GSTIN'}
          </span>
        </Info>
        <Info label="Bilty total">
          {formatInr(t.grandTotalPaise)}
          <span className="block text-xs text-slate-500">
            GST {bilty.gstRateBps / 100}% ·{' '}
            {t.taxType === 'IGST' ? 'IGST' : t.taxType === 'NONE' ? 'none' : 'CGST + SGST'}
          </span>
        </Info>
        <Info label="Still to be paid">
          {formatInr(bilty.outstandingPaise)}
          {bilty.notesPaise ? (
            <span className="block text-xs text-slate-500">
              incl. notes {bilty.notesPaise < 0 ? '−' : '+'}
              {formatInr(Math.abs(bilty.notesPaise))}
            </span>
          ) : null}
        </Info>
      </Card>
      {bilty.status === 'CANCELLED' ? (
        <p className="text-sm text-red-700">This bilty is cancelled; it can't have notes.</p>
      ) : (
        <NoteForm
          bilty={{
            id: bilty.id,
            biltyDate: bilty.biltyDate,
            gstRateBps: bilty.gstRateBps,
            supplierStateCode: bilty.branch.stateCode,
            placeOfSupply: t.placeOfSupply,
            maxCreditPaise: t.grandTotalPaise + bilty.notesPaise,
          }}
        />
      )}
    </div>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-slate-500">{label}</p>
      <p className="font-medium">{children}</p>
    </div>
  );
}
