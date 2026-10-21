import {
  amountInWords,
  type BiltyDto,
  type CollectionDto,
  type CompanyProfileDto,
  formatInr,
  type InvoiceDto,
  PAYMENT_MODE_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PrintToolbar } from '@/app/print/bilty/[id]/print-toolbar';
import { CompanyBlock, CompanyName } from '@/components/company-name';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Money receipt' };

const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN');

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2 border-b border-dotted border-slate-500 py-1.5">
      <span className="w-40 shrink-0 text-slate-600">{label}</span>
      <span className="font-semibold">{children}</span>
    </div>
  );
}

/** A money receipt for one payment against a bilty (docs/PLAN.md 5.11). */
export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminUser();
  const { id } = await params;
  const c = await adminFetch<CollectionDto>(`/collections/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const [bilty, company, invoice] = await Promise.all([
    adminFetch<BiltyDto>(`/bilties/${c.biltyId}`),
    adminFetch<CompanyProfileDto>('/settings/company'),
    c.invoiceId ? adminFetch<InvoiceDto>(`/invoices/${c.invoiceId}`) : Promise.resolve(null),
  ]);
  const payer =
    invoice?.party ?? (bilty.billTo === 'CONSIGNOR' ? bilty.consignor : bilty.consignee);
  // A payment against a bill is split over its bilties; the receipt shows the whole payment.
  const whole = invoice?.payments.find((p) => p.receiptNumber === c.receiptNumber);
  const amountPaise = whole?.amountPaise ?? c.amountPaise;
  const tdsPaise = whole?.tdsPaise ?? c.tdsPaise;
  const settled = amountPaise + tdsPaise;

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <style>{'@page { size: A5 landscape; margin: 8mm; }'}</style>
      <PrintToolbar
        backHref={invoice ? `/admin/invoices/${invoice.id}` : `/admin/bilties/${c.biltyId}`}
        backLabel={invoice ? 'Back to bill' : 'Back to bilty'}
        note="Receipt on A5."
      />
      <section className="relative mx-auto my-6 w-full max-w-[200mm] bg-white p-[8mm] text-[12px] leading-snug text-black print:my-0">
        {c.cancelledAt ? (
          <p className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-12 border-4 border-red-700 px-6 py-2 text-3xl font-extrabold text-red-700 opacity-70">
            CANCELLED
          </p>
        ) : null}
        <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-2">
          <CompanyBlock company={company}>
            <CompanyName company={company} className="text-xl font-extrabold" />
            {company.brandName && company.brandName !== company.legalName ? (
              <p className="text-[10px] font-semibold">a product of {company.legalName}</p>
            ) : null}
            <p>
              GSTIN {bilty.branch.gstin ?? '—'}
              {company.phone ? ` · Mob: ${company.phone}` : ''}
            </p>
          </CompanyBlock>
          <div className="text-right">
            <p className="border-2 border-black px-2 py-0.5 text-[12px] font-extrabold uppercase">
              Money receipt
            </p>
            <p className="mt-1 font-mono text-sm font-extrabold">{c.receiptNumber ?? '—'}</p>
            <p>Date: {day(c.receivedOn)}</p>
          </div>
        </div>

        <div className="mt-3">
          <Line label="Received with thanks from">{payer.name}</Line>
          <Line label="The sum of">
            {formatInr(amountPaise)} ({amountInWords(amountPaise)})
          </Line>
          <Line label="By">
            {PAYMENT_MODE_LABELS[c.mode]}
            {c.reference ? ` · ${c.reference}` : ''}
          </Line>
          {invoice ? (
            <Line label="Against bill">
              {invoice.number} dated {day(invoice.invoiceDate)} ({invoice.lines.length} bilties)
            </Line>
          ) : (
            <Line label="Against bilty">
              {bilty.number} dated {day(bilty.biltyDate)} · {bilty.originCity} →{' '}
              {bilty.destinationCity}
            </Line>
          )}
          {tdsPaise ? (
            <Line label="TDS deducted">
              {formatInr(tdsPaise)} ({invoice ? 'bill' : 'bilty'} settled by {formatInr(settled)})
            </Line>
          ) : null}
          {c.note ? <Line label="Note">{c.note}</Line> : null}
        </div>

        <div className="mt-8 flex items-end justify-between">
          <p className="border-2 border-black px-3 py-1 text-lg font-extrabold tabular-nums">
            {formatInr(amountPaise)}
          </p>
          <div className="text-center">
            <p className="font-semibold">For {company.legalName}</p>
            <div className="h-10" />
            <p className="border-t border-slate-800 px-6 text-[10px]">
              Authorised signatory{c.createdByName ? ` (${c.createdByName})` : ''}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
