import {
  type CompanyProfileDto,
  formatInr,
  type LoadDto,
  PAYMENT_TYPE_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PrintToolbar } from '@/app/print/bilty/[id]/print-toolbar';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { requireAdminUser } from '@/lib/session';
import { count } from '@/lib/text';

export const metadata: Metadata = { title: 'Load manifest' };

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="border border-slate-800 px-1.5 py-1">
      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-600">{label}</p>
      <p className="font-semibold">{value || '—'}</p>
    </div>
  );
}

/** The manifest handed over with a load: one line per bilty, for the leaseholder and the railway. */
export default async function PrintLoadPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminUser();
  const { id } = await params;
  const [load, company] = await Promise.all([
    adminFetch<LoadDto>(`/loads/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<CompanyProfileDto>('/settings/company'),
  ]);
  const cell = '[&>*]:border [&>*]:border-slate-800 [&>*]:px-1 [&>*]:py-0.5';

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <style>{'@page { size: A4; margin: 8mm; }'}</style>
      <PrintToolbar
        backHref={`/admin/loads/${id}`}
        backLabel="Back to load"
        note="Manifest on A4."
      />
      <section className="mx-auto my-6 w-full max-w-[200mm] bg-white p-[6mm] text-[10.5px] leading-snug text-black print:my-0">
        <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-1.5">
          <div>
            <p className="text-xl font-extrabold leading-tight">
              {company.brandName ?? company.legalName}
            </p>
            {company.brandName && company.brandName !== company.legalName ? (
              <p className="text-[10px] font-semibold">a product of {company.legalName}</p>
            ) : null}
            {company.phone ? <p>Mob: {company.phone}</p> : null}
          </div>
          <div className="text-right">
            <p className="border-2 border-black px-2 py-0.5 text-[12px] font-extrabold uppercase">
              Loading manifest
            </p>
            <p className="mt-1 font-mono text-sm font-extrabold">{load.number}</p>
            {load.status === 'CANCELLED' ? (
              <p className="mt-1 border-2 border-red-700 px-2 text-sm font-extrabold text-red-700">
                CANCELLED
              </p>
            ) : null}
          </div>
        </div>

        <div className="mt-1 grid grid-cols-4 gap-1">
          <Field label="From" value={`${load.originStation.code} · ${load.originStation.name}`} />
          <Field
            label="To"
            value={
              load.destinationStation
                ? `${load.destinationStation.code} · ${load.destinationStation.name}`
                : 'Several'
            }
          />
          <Field
            label="Train"
            value={[load.trainNumber, load.trainName].filter(Boolean).join(' ')}
          />
          <Field
            label="Departure"
            value={
              load.departureDate
                ? new Date(`${load.departureDate}T00:00:00`).toLocaleDateString('en-IN')
                : null
            }
          />
          <Field label="Leaseholder" value={load.leaseholder?.name} />
          <Field label="PWB / RR no." value={load.pwbNumber} />
          <Field label="MR no." value={load.mrNumber} />
          <Field label="Loaded" value={load.loadedAt ? formatDateTime(load.loadedAt) : null} />
        </div>

        <table className="mt-2 w-full border-collapse text-left">
          <thead>
            <tr className={`${cell} [&>*]:text-[9px] [&>*]:uppercase`}>
              <th>#</th>
              <th>Bilty no.</th>
              <th>To</th>
              <th>Consignor</th>
              <th>Consignee</th>
              <th className="text-right">Pkgs</th>
              <th className="text-right">Weight</th>
              <th>Payment</th>
              <th>E-way bill</th>
            </tr>
          </thead>
          <tbody>
            {load.bilties.map((b, i) => (
              <tr key={b.id} className={cell}>
                <td>{i + 1}</td>
                <td className="font-mono font-semibold">{b.number}</td>
                <td>{b.destinationCode ?? b.destination}</td>
                <td>{b.consignorName}</td>
                <td>{b.consigneeName}</td>
                <td className="text-right tabular-nums">{b.packages}</td>
                <td className="text-right tabular-nums">{formatKg(b.chargeableWeightGrams)}</td>
                <td>
                  {PAYMENT_TYPE_LABELS[b.paymentType]}
                  {b.paymentType === 'TO_PAY' ? ` ${formatInr(b.balancePaise)}` : ''}
                </td>
                <td className="font-mono">{b.ewayBillNumber ?? ''}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className={`${cell} font-bold`}>
              <td colSpan={5}>Total: {count(load.totals.bilties, 'bilty', 'bilties')}</td>
              <td className="text-right tabular-nums">{load.totals.packages}</td>
              <td className="text-right tabular-nums">
                {formatKg(load.totals.chargeableWeightGrams)}
              </td>
              <td colSpan={2}>
                {load.totals.toPayPaise ? `To Pay ${formatInr(load.totals.toPayPaise)}` : ''}
              </td>
            </tr>
          </tfoot>
        </table>

        <div className="mt-10 grid grid-cols-3 gap-6 text-center text-[9px]">
          <p className="border-t border-slate-800 pt-1">Prepared by ({company.legalName})</p>
          <p className="border-t border-slate-800 pt-1">Leaseholder / loader</p>
          <p className="border-t border-slate-800 pt-1">Received by (destination)</p>
        </div>
      </section>
    </div>
  );
}
