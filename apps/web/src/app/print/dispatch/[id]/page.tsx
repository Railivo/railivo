import type { CompanyProfileDto, DispatchDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PrintToolbar } from '@/app/print/bilty/[id]/print-toolbar';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';
import { count } from '@/lib/text';

export const metadata: Metadata = { title: 'Dispatch list' };

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="border border-slate-800 px-1.5 py-1">
      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-600">{label}</p>
      <p className="font-semibold">{value || '—'}</p>
    </div>
  );
}

/** Goes with the vehicle to the hub: one line per bilty, ticked off by the loading agent. */
export default async function PrintDispatchPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminUser();
  const { id } = await params;
  const [d, company] = await Promise.all([
    adminFetch<DispatchDto>(`/hub-dispatches/${id}`).catch((error) => {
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
        backHref={`/admin/dispatches/${id}`}
        backLabel="Back to dispatch"
        note="Dispatch list on A4."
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
              Dispatch to hub
            </p>
            <p className="mt-1 font-mono text-sm font-extrabold">{d.number}</p>
            {d.status === 'CANCELLED' ? (
              <p className="mt-1 border-2 border-red-700 px-2 text-sm font-extrabold text-red-700">
                CANCELLED
              </p>
            ) : null}
          </div>
        </div>

        <div className="mt-1 grid grid-cols-4 gap-1">
          <Field label="From branch" value={d.branch.code} />
          <Field
            label="To hub"
            value={`${d.hub.name} (${d.hub.stations.map((s) => s.code).join(', ')})`}
          />
          <Field
            label="Sent on"
            value={new Date(`${d.sentOn}T00:00:00`).toLocaleDateString('en-IN')}
          />
          <Field
            label="Loading agent"
            value={d.agent ? `${d.agent.name} · ${d.agent.phone}` : null}
          />
          <Field label="Vehicle" value={d.vehicleNumber} />
          <Field label="Transporter" value={d.transporter} />
          <Field label="Driver mobile" value={d.driverMobile} />
          <Field label="Notes" value={d.notes} />
        </div>

        <table className="mt-2 w-full border-collapse text-left">
          <thead>
            <tr className={`${cell} [&>*]:text-[9px] [&>*]:uppercase`}>
              <th>#</th>
              <th>Bilty no.</th>
              <th>From → To</th>
              <th>Consignor</th>
              <th>Consignee</th>
              <th className="text-right">Pkgs</th>
              <th className="text-right">Weight</th>
              <th className="w-16">Received ✓</th>
            </tr>
          </thead>
          <tbody>
            {d.items.map((i, n) => (
              <tr key={i.biltyId} className={cell}>
                <td>{n + 1}</td>
                <td className="font-mono font-semibold">{i.number}</td>
                <td>
                  {i.originCode ?? '?'} → {i.destinationCode ?? i.destination}
                </td>
                <td>{i.consignorName}</td>
                <td>{i.consigneeName}</td>
                <td className="text-right tabular-nums">{i.packages}</td>
                <td className="text-right tabular-nums">{formatKg(i.chargeableWeightGrams)}</td>
                <td />
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className={`${cell} font-bold`}>
              <td colSpan={5}>Total: {count(d.totals.bilties, 'bilty', 'bilties')}</td>
              <td className="text-right tabular-nums">{d.totals.packages}</td>
              <td className="text-right tabular-nums">
                {formatKg(d.totals.chargeableWeightGrams)}
              </td>
              <td />
            </tr>
          </tfoot>
        </table>

        <div className="mt-10 grid grid-cols-3 gap-6 text-center text-[9px]">
          <p className="border-t border-slate-800 pt-1">Sent by ({company.legalName})</p>
          <p className="border-t border-slate-800 pt-1">Driver</p>
          <p className="border-t border-slate-800 pt-1">Received at hub (loading agent)</p>
        </div>
      </section>
    </div>
  );
}
