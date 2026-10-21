import {
  amountInWords,
  type BiltyNoteDto,
  type BranchDto,
  type CompanyProfileDto,
  formatInr,
  NOTE_KIND_LABELS,
  stateByCode,
} from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PrintToolbar } from '@/app/print/bilty/[id]/print-toolbar';
import { CompanyBlock, CompanyName } from '@/components/company-name';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Credit or debit note' };

const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN');

/** A credit or debit note on A4, against the bilty it corrects (docs/PLAN.md 5.11). */
export default async function PrintNotePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminUser();
  const { id } = await params;
  const n = await adminFetch<BiltyNoteDto>(`/notes/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const [company, branches] = await Promise.all([
    adminFetch<CompanyProfileDto>('/settings/company'),
    adminFetch<BranchDto[]>('/branches'),
  ]);
  const branch = branches.find((b) => b.id === n.branch.id);
  const rate = n.gstRateBps / 100;
  const rows: [string, number][] = [
    ['Amount', n.taxablePaise],
    ...(n.igstPaise ? [[`IGST @ ${rate}%`, n.igstPaise] as [string, number]] : []),
    ...(n.cgstPaise ? [[`CGST @ ${rate / 2}%`, n.cgstPaise] as [string, number]] : []),
    ...(n.sgstPaise ? [[`SGST @ ${rate / 2}%`, n.sgstPaise] as [string, number]] : []),
    ...(n.utgstPaise ? [[`UTGST @ ${rate / 2}%`, n.utgstPaise] as [string, number]] : []),
  ];

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <style>{'@page { size: A4; margin: 8mm; }'}</style>
      <PrintToolbar
        backHref={`/admin/notes/${id}`}
        backLabel="Back to note"
        note={`${NOTE_KIND_LABELS[n.kind]} on A4.`}
      />
      <section className="relative mx-auto my-6 w-full max-w-[200mm] bg-white p-[7mm] text-[10.5px] leading-snug text-black print:my-0">
        {n.cancelledAt ? (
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
              {[branch?.city, stateByCode(n.branch.stateCode)?.name].filter(Boolean).join(', ')}
              {company.phone ? ` · Mob: ${company.phone}` : ''}
              {company.email ? ` · ${company.email}` : ''}
            </p>
            <p>
              GSTIN <strong className="font-mono">{n.branch.gstin ?? '—'}</strong> · PAN{' '}
              <strong className="font-mono">{company.pan ?? '—'}</strong>
            </p>
          </CompanyBlock>
          <div className="text-right">
            <p className="border-2 border-black px-2 py-0.5 text-[12px] font-extrabold uppercase">
              {NOTE_KIND_LABELS[n.kind]}
            </p>
            <p className="mt-1 font-mono text-sm font-extrabold">{n.number}</p>
            <p>Date: {day(n.noteDate)}</p>
          </div>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <div className="border border-slate-800 p-2">
            <p className="text-[9px] font-bold uppercase text-slate-600">Issued to</p>
            <p className="text-[12px] font-bold">{n.party.name}</p>
            {n.party.address ? <p className="whitespace-pre-line">{n.party.address}</p> : null}
            <p>GSTIN: {n.party.gstin ?? '—'}</p>
            <p>
              Place of supply: {stateByCode(n.placeOfSupply)?.name ?? n.placeOfSupply} (
              {n.placeOfSupply})
            </p>
          </div>
          <div className="border border-slate-800 p-2">
            <p className="text-[9px] font-bold uppercase text-slate-600">Against</p>
            <p>
              Bilty <strong className="font-mono">{n.bilty.number}</strong> dated{' '}
              {day(n.bilty.biltyDate)}, {n.bilty.route}, total {formatInr(n.bilty.grandTotalPaise)}
            </p>
            {n.invoice ? (
              <p>
                On bill <strong className="font-mono">{n.invoice.number}</strong>
              </p>
            ) : null}
          </div>
        </div>

        <div className="mt-2 border border-slate-800 p-2">
          <p className="text-[9px] font-bold uppercase text-slate-600">Reason</p>
          <p className="whitespace-pre-line">{n.reason}</p>
        </div>

        <div className="mt-2 grid grid-cols-[1fr_70mm] gap-2">
          <p className="italic">
            {n.kind === 'CREDIT' ? 'Credited' : 'Debited'}: {amountInWords(n.totalPaise)}
          </p>
          <div className="border border-slate-800">
            {rows.map(([label, paise]) => (
              <div
                key={label}
                className="flex justify-between border-b border-slate-300 px-1.5 py-0.5"
              >
                <span>{label}</span>
                <span className="tabular-nums">{formatInr(paise)}</span>
              </div>
            ))}
            <div className="flex justify-between bg-slate-100 px-1.5 py-1 text-sm font-extrabold">
              <span>{n.kind === 'CREDIT' ? 'Total credited' : 'Total debited'}</span>
              <span className="tabular-nums">{formatInr(n.totalPaise)}</span>
            </div>
          </div>
        </div>

        <div className="mt-10 flex justify-end">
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
