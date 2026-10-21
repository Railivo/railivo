import {
  type CompanyProfileDto,
  formatInr,
  type LoadBiltyRow,
  type LoadDto,
  type ManifestColumn,
  PAYMENT_TYPE_LABELS,
  type PrintLayoutsDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PrintToolbar } from '@/app/print/bilty/[id]/print-toolbar';
import { CompanyName } from '@/components/company-name';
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

const FONT = { small: 'text-[9.5px]', normal: 'text-[10.5px]', large: 'text-[11.5px]' } as const;
const RIGHT: ManifestColumn[] = ['packages', 'weight'];

function cellFor(key: ManifestColumn, b: LoadBiltyRow, i: number): React.ReactNode {
  switch (key) {
    case 'serial':
      return i + 1;
    case 'number':
      return <span className="font-mono font-semibold">{b.number}</span>;
    case 'destination':
      return b.destinationCode ?? b.destination;
    case 'consignor':
      return b.consignorName;
    case 'consignee':
      return b.consigneeName;
    case 'packages':
      return b.packages;
    case 'weight':
      return formatKg(b.chargeableWeightGrams);
    case 'payment':
      return `${PAYMENT_TYPE_LABELS[b.paymentType]}${b.paymentType === 'TO_PAY' ? ` ${formatInr(b.balancePaise)}` : ''}`;
    case 'ewayBill':
      return <span className="font-mono">{b.ewayBillNumber ?? ''}</span>;
    case 'dispatch':
      return b.dispatchNumber ?? '';
  }
}

/** The manifest handed over with a load: one line per bilty, for the leaseholder and the railway. */
export default async function PrintLoadPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminUser();
  const { id } = await params;
  const [load, company, layouts] = await Promise.all([
    adminFetch<LoadDto>(`/loads/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<CompanyProfileDto>('/settings/company'),
    adminFetch<PrintLayoutsDto>('/settings/print-layouts'),
  ]);
  const layout = layouts.manifest;
  const columns = layout.columns.filter((c) => c.show);
  const show = (d: (typeof layout.hide)[number]) => !layout.hide.includes(d);
  // Totals sit under their columns; everything before the first of them carries the count.
  const firstTotal = columns.findIndex((c) => RIGHT.includes(c.key));
  const cell = '[&>*]:border [&>*]:border-slate-800 [&>*]:px-1 [&>*]:py-0.5';

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <style>{'@page { size: A4; margin: 8mm; }'}</style>
      <PrintToolbar
        backHref={`/admin/loads/${id}`}
        backLabel="Back to load"
        note="Manifest on A4."
      />
      <section
        className={`mx-auto my-6 w-full max-w-[200mm] bg-white p-[6mm] ${FONT[layout.fontSize]} leading-snug text-black print:my-0`}
      >
        <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-1.5">
          <div>
            <CompanyName company={company} />
            {company.brandName && company.brandName !== company.legalName ? (
              <p className="text-[10px] font-semibold">a product of {company.legalName}</p>
            ) : null}
            {company.phone ? <p>Mob: {company.phone}</p> : null}
          </div>
          <div className="text-right">
            <p className="border-2 border-black px-2 py-0.5 text-[12px] font-extrabold uppercase">
              {layout.title}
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
          {show('leaseholder') ? (
            <Field label="Leaseholder" value={load.leaseholder?.name} />
          ) : null}
          {show('pwb') ? <Field label="PWB / RR no." value={load.pwbNumber} /> : null}
          {show('mr') ? <Field label="MR no." value={load.mrNumber} /> : null}
          {show('loadedAt') ? (
            <Field label="Loaded" value={load.loadedAt ? formatDateTime(load.loadedAt) : null} />
          ) : null}
        </div>

        <table className="mt-2 w-full border-collapse text-left">
          <thead>
            <tr className={`${cell} [&>*]:text-[9px] [&>*]:uppercase`}>
              {columns.map((c) => (
                <th key={c.key} className={RIGHT.includes(c.key) ? 'text-right' : ''}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {load.bilties.map((b, i) => (
              <tr key={b.id} className={cell}>
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={RIGHT.includes(c.key) ? 'text-right tabular-nums' : ''}
                  >
                    {cellFor(c.key, b, i)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className={`${cell} font-bold`}>
              <td colSpan={Math.max(firstTotal < 0 ? columns.length : firstTotal, 1)}>
                Total: {count(load.totals.bilties, 'bilty', 'bilties')}
                {show('toPayTotal') && load.totals.toPayPaise
                  ? ` · To Pay ${formatInr(load.totals.toPayPaise)}`
                  : ''}
              </td>
              {firstTotal < 0
                ? null
                : columns.slice(Math.max(firstTotal, 1)).map((c) => (
                    <td key={c.key} className="text-right tabular-nums">
                      {c.key === 'packages'
                        ? load.totals.packages
                        : c.key === 'weight'
                          ? formatKg(load.totals.chargeableWeightGrams)
                          : ''}
                    </td>
                  ))}
            </tr>
          </tfoot>
        </table>

        {layout.note ? (
          <p className="mt-2 whitespace-pre-line border border-slate-800 p-1.5 font-semibold">
            {layout.note}
          </p>
        ) : null}

        {layout.signatures.length ? (
          <div
            className="mt-10 grid gap-6 text-center text-[9px]"
            style={{ gridTemplateColumns: `repeat(${layout.signatures.length}, minmax(0, 1fr))` }}
          >
            {layout.signatures.map((s, i) => (
              <p key={s} className="border-t border-slate-800 pt-1">
                {s}
                {i === 0 && s === 'Prepared by' ? ` (${company.legalName})` : ''}
              </p>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
