import {
  amountInWords,
  type BranchDto,
  type CompanyProfileDto,
  formatInr,
  type InvoiceDto,
  PAYMENT_TYPE_LABELS,
  stateByCode,
} from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { PrintToolbar } from '@/app/print/bilty/[id]/print-toolbar';
import { CompanyBlock, CompanyName } from '@/components/company-name';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Bill' };

const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN');

/** A customer's GST bill on A4, listing the bilties it covers (docs/PLAN.md 5.11). */
export default async function PrintInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminUser();
  const { id } = await params;
  const inv = await adminFetch<InvoiceDto>(`/invoices/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const [company, branches] = await Promise.all([
    adminFetch<CompanyProfileDto>('/settings/company'),
    adminFetch<BranchDto[]>('/branches'),
  ]);
  const branch = branches.find((b) => b.id === inv.branch.id);
  const t = inv.totals;
  // Paid before the bill was made (e.g. Paid bilties settled at booking).
  const alreadyPaid = Math.max(0, t.grandTotalPaise - t.advancePaise - t.billedPaise);
  const oneDay = inv.periodFrom === inv.periodTo;
  let qr: string | null = null;
  if (company.upiId && t.duePaise > 0 && inv.status !== 'CANCELLED') {
    const upi = new URLSearchParams({
      pa: company.upiId,
      pn: company.legalName,
      am: (t.duePaise / 100).toFixed(2),
      cu: 'INR',
      tn: inv.number,
    });
    qr = await QRCode.toString(`upi://pay?${upi}`, {
      type: 'svg',
      margin: 0,
      errorCorrectionLevel: 'M',
    });
  }
  const cell = '[&>*]:border [&>*]:border-slate-800 [&>*]:px-1 [&>*]:py-0.5';
  const terms = (company.terms ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <style>{'@page { size: A4; margin: 8mm; }'}</style>
      <PrintToolbar
        backHref={`/admin/invoices/${id}`}
        backLabel="Back to bill"
        note="Bill on A4."
      />
      <section className="relative mx-auto my-6 w-full max-w-[200mm] bg-white p-[7mm] text-[10.5px] leading-snug text-black print:my-0">
        {inv.status === 'CANCELLED' ? (
          <p className="absolute top-40 left-1/2 -translate-x-1/2 -rotate-12 border-4 border-red-700 px-6 py-2 text-4xl font-extrabold text-red-700 opacity-60">
            CANCELLED
          </p>
        ) : null}
        <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-2">
          <CompanyBlock company={company}>
            <CompanyName company={company} className="text-xl font-extrabold" />
            {company.brandName && company.brandName !== company.legalName ? (
              <p className="text-[10px] font-semibold">a product of {company.legalName}</p>
            ) : null}
            {branch?.address ? <p className="whitespace-pre-line">{branch.address}</p> : null}
            <p>
              {[branch?.city, stateByCode(inv.branch.stateCode)?.name].filter(Boolean).join(', ')}
              {company.phone ? ` · Mob: ${company.phone}` : ''}
              {company.email ? ` · ${company.email}` : ''}
            </p>
            <p>
              GSTIN <strong className="font-mono">{inv.branch.gstin ?? '—'}</strong> · PAN{' '}
              <strong className="font-mono">{company.pan ?? '—'}</strong>
            </p>
          </CompanyBlock>
          <div className="text-right">
            <p className="border-2 border-black px-2 py-0.5 text-[12px] font-extrabold uppercase">
              Invoice
            </p>
            <p className="mt-1 font-mono text-sm font-extrabold">{inv.number}</p>
            <p>Date: {day(inv.invoiceDate)}</p>
            {t.billedPaise > 0 ? (
              <p>Due by: {day(inv.dueDate)}</p>
            ) : (
              <p className="font-bold">Paid</p>
            )}
          </div>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <div className="border border-slate-800 p-2">
            <p className="text-[9px] font-bold uppercase text-slate-600">Billed to</p>
            <p className="text-[12px] font-bold">{inv.party.name}</p>
            {inv.party.address ? <p className="whitespace-pre-line">{inv.party.address}</p> : null}
            <p>GSTIN: {inv.party.gstin ?? '—'}</p>
          </div>
          <div className="border border-slate-800 p-2">
            <p className="text-[9px] font-bold uppercase text-slate-600">For</p>
            <p className="font-semibold">
              Transport of goods,{' '}
              {oneDay
                ? `bilties dated ${day(inv.periodFrom)}`
                : `bilties dated ${day(inv.periodFrom)} to ${day(inv.periodTo)}`}
            </p>
            <p>
              {inv.lines.length === 1 ? '1 bilty' : `${inv.lines.length} bilties`}. Each bilty is a
              GST document; this bill totals them.
            </p>
          </div>
        </div>

        <table className="mt-2 w-full border-collapse text-left">
          <thead>
            <tr className={`${cell} [&>*]:text-[9px] [&>*]:uppercase`}>
              <th>#</th>
              <th>Bilty no.</th>
              <th>Date</th>
              <th>Route</th>
              <th>Consignee</th>
              <th>Payment</th>
              <th className="text-right">Pkgs</th>
              <th className="text-right">Taxable</th>
              <th className="text-right">GST</th>
              <th className="text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l, i) => (
              <tr key={l.biltyId} className={cell}>
                <td>{i + 1}</td>
                <td className="font-mono font-semibold">{l.number}</td>
                <td>{day(l.biltyDate)}</td>
                <td>{l.route}</td>
                <td>{l.consigneeName}</td>
                <td>{PAYMENT_TYPE_LABELS[l.paymentType]}</td>
                <td className="text-right tabular-nums">{l.packages}</td>
                <td className="text-right tabular-nums">{formatInr(l.subtotalPaise)}</td>
                <td className="text-right tabular-nums">{formatInr(l.totalTaxPaise)}</td>
                <td className="text-right tabular-nums">{formatInr(l.grandTotalPaise)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-2 grid grid-cols-[1fr_70mm] gap-2">
          <div>
            <p className="italic">Invoice value: {amountInWords(t.grandTotalPaise)}</p>
            {inv.notes ? <p className="mt-1">Note: {inv.notes}</p> : null}
            {company.bankName || company.bankAccountNumber ? (
              <p className="mt-2">
                <strong>Bank:</strong> {company.bankName ?? ''}
                {company.bankAccountNumber ? ` · A/C ${company.bankAccountNumber}` : ''}
                {company.bankIfsc ? ` · IFSC ${company.bankIfsc}` : ''}
                {company.upiId ? ` · UPI ${company.upiId}` : ''}
              </p>
            ) : null}
            {terms.length ? (
              <ol className="mt-1 list-decimal pl-4 text-[8.5px] leading-tight">
                {terms.map((term) => (
                  <li key={term}>{term}</li>
                ))}
              </ol>
            ) : null}
          </div>
          <div className="border border-slate-800">
            {[
              ['Taxable value', t.subtotalPaise],
              ...(t.igstPaise ? [['IGST', t.igstPaise]] : []),
              ...(t.cgstPaise ? [['CGST', t.cgstPaise]] : []),
              ...(t.sgstPaise ? [['SGST', t.sgstPaise]] : []),
              ...(t.utgstPaise ? [['UTGST', t.utgstPaise]] : []),
              ['Total of bilties', t.grandTotalPaise],
              ...(t.advancePaise ? [['Less advance', -t.advancePaise]] : []),
              ...(alreadyPaid ? [['Less already paid', -alreadyPaid]] : []),
            ].map(([label, paise]) => (
              <div
                key={label as string}
                className="flex justify-between border-b border-slate-300 px-1.5 py-0.5"
              >
                <span>{label}</span>
                <span className="tabular-nums">{formatInr(paise as number)}</span>
              </div>
            ))}
            <div className="flex justify-between bg-slate-100 px-1.5 py-1 text-sm font-extrabold">
              <span>Amount billed</span>
              <span className="tabular-nums">{formatInr(t.billedPaise)}</span>
            </div>
            {t.notesPaise ? (
              <div className="flex justify-between px-1.5 py-0.5">
                <span>{t.notesPaise < 0 ? 'Credit notes' : 'Debit notes'} since</span>
                <span className="tabular-nums">
                  {t.notesPaise < 0 ? '−' : '+'}
                  {formatInr(Math.abs(t.notesPaise))}
                </span>
              </div>
            ) : null}
            {t.receivedPaise || t.notesPaise ? (
              <>
                <div className="flex justify-between px-1.5 py-0.5">
                  <span>Received</span>
                  <span className="tabular-nums">{formatInr(t.receivedPaise)}</span>
                </div>
                <div className="flex justify-between px-1.5 py-0.5 font-bold">
                  <span>Balance due</span>
                  <span className="tabular-nums">{formatInr(t.duePaise)}</span>
                </div>
              </>
            ) : null}
          </div>
        </div>

        <div className="mt-6 flex items-end justify-between">
          {qr ? (
            <div className="text-center">
              <div
                className="h-[24mm] w-[24mm]"
                // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG generated on our server from our own UPI ID
                dangerouslySetInnerHTML={{ __html: qr }}
              />
              <p className="text-[8px]">Scan to pay {formatInr(t.duePaise)}</p>
            </div>
          ) : (
            <span />
          )}
          <div className="text-center">
            <p className="font-semibold">For {company.legalName}</p>
            <div className="h-10" />
            <p className="border-t border-slate-800 px-6 text-[9px]">Authorised signatory</p>
          </div>
        </div>
      </section>
    </div>
  );
}
