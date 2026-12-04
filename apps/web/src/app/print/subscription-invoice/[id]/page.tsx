import {
  amountInWords,
  formatInr,
  type SubscriptionInvoiceDto,
  stateByCode,
} from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PrintToolbar } from '@/app/print/bilty/[id]/print-toolbar';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Railivo tax invoice' };

const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN');
const state = (code: string) => `${stateByCode(code)?.name ?? code} (${code})`;

/** A tax invoice for one month of a company's Railivo plan, on A4 (decision 0077). */
export default async function PrintSubscriptionInvoice({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user } = await requireAdminUser();
  const { id } = await params;
  const inv = await adminFetch<SubscriptionInvoiceDto>(`/billing/invoices/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const rows: [string, number][] = [
    ...(inv.igstPaise ? [['IGST @ 18%', inv.igstPaise] as [string, number]] : []),
    ...(inv.cgstPaise ? [['CGST @ 9%', inv.cgstPaise] as [string, number]] : []),
    ...(inv.sgstPaise ? [['SGST @ 9%', inv.sgstPaise] as [string, number]] : []),
    ...(inv.utgstPaise ? [['UTGST @ 9%', inv.utgstPaise] as [string, number]] : []),
  ];
  const back = user.platform ? `/admin/platform/${inv.tenant.id}` : '/admin/settings/billing';

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <style>{'@page { size: A4; margin: 8mm; }'}</style>
      <PrintToolbar backHref={back} backLabel="Back" note="Tax invoice on A4." />
      <section className="relative mx-auto my-6 w-full max-w-[200mm] bg-white p-[7mm] text-[10.5px] leading-snug text-black print:my-0">
        {inv.cancelledAt ? (
          <p className="absolute top-40 left-1/2 -translate-x-1/2 -rotate-12 border-4 border-red-700 px-6 py-2 text-4xl font-extrabold text-red-700 opacity-60">
            CANCELLED
          </p>
        ) : null}
        <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-2">
          <div>
            <p className="text-xl font-extrabold">{inv.supplier.name}</p>
            {inv.supplier.address ? <p>{inv.supplier.address}</p> : null}
            <p>State: {state(inv.supplier.stateCode)}</p>
            {inv.supplier.gstin ? (
              <p className="font-semibold">GSTIN {inv.supplier.gstin}</p>
            ) : null}
          </div>
          <div className="text-right">
            <p className="text-lg font-extrabold">TAX INVOICE</p>
            <p>
              No. <strong>{inv.number}</strong>
            </p>
            <p>Date {day(inv.invoiceDate)}</p>
            <p>For {inv.month}</p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-4">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-wide text-slate-600">Bill to</p>
            <p className="text-sm font-bold">{inv.recipient.name}</p>
            {inv.recipient.address ? <p>{inv.recipient.address}</p> : null}
            <p>State: {state(inv.recipient.stateCode)}</p>
            {inv.recipient.gstin ? (
              <p className="font-semibold">GSTIN {inv.recipient.gstin}</p>
            ) : null}
          </div>
          <div className="text-right">
            <p>Place of supply: {state(inv.placeOfSupply)}</p>
            <p>Reverse charge: No</p>
          </div>
        </div>

        <table className="mt-4 w-full border-collapse">
          <thead>
            <tr className="border-y border-black text-left">
              <th className="py-1">Description</th>
              <th className="py-1">SAC</th>
              <th className="py-1 text-right">Taxable value</th>
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l) => (
              <tr key={l.description} className="border-b border-slate-300">
                <td className="py-1">Railivo subscription: {l.description}</td>
                <td className="py-1">{l.sac}</td>
                <td className="py-1 text-right tabular-nums">{formatInr(l.taxablePaise)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-3 ml-auto w-72">
          <div className="flex justify-between py-0.5">
            <span>Taxable value</span>
            <span className="tabular-nums">{formatInr(inv.taxablePaise)}</span>
          </div>
          {rows.map(([label, paise]) => (
            <div key={label} className="flex justify-between py-0.5">
              <span>{label}</span>
              <span className="tabular-nums">{formatInr(paise)}</span>
            </div>
          ))}
          <div className="mt-1 flex justify-between border-t-2 border-black py-1 text-sm font-extrabold">
            <span>Total</span>
            <span className="tabular-nums">{formatInr(inv.totalPaise)}</span>
          </div>
        </div>
        <p className="mt-2">Amount in words: {amountInWords(inv.totalPaise)}</p>
        <p className="mt-4 text-slate-600">
          Charged to {inv.recipient.name}&apos;s Railivo wallet. This is a computer-generated
          invoice.
        </p>
        {inv.cancelledAt ? (
          <p className="mt-2 font-semibold text-red-700">Cancelled: {inv.cancelReason}</p>
        ) : null}
      </section>
    </div>
  );
}
