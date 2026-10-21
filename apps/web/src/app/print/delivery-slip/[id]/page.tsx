import { type BiltyDto, type CompanyProfileDto, formatInr } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PrintToolbar } from '@/app/print/bilty/[id]/print-toolbar';
import { CompanyName } from '@/components/company-name';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Delivery slip' };

const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN');

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border border-slate-800 px-2 py-1.5">
      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-600">{title}</p>
      <div className="font-semibold">{children}</div>
    </div>
  );
}

/** Handed over with the goods at delivery, for the receiver to sign (docs/PLAN.md 5.11). */
export default async function DeliverySlipPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminUser();
  const { id } = await params;
  const [bilty, company] = await Promise.all([
    adminFetch<BiltyDto>(`/bilties/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<CompanyProfileDto>('/settings/company'),
  ]);
  const d = bilty.delivery;
  const toPay = bilty.paymentType === 'TO_PAY';

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <style>{'@page { size: A5 landscape; margin: 8mm; }'}</style>
      <PrintToolbar
        backHref={`/admin/bilties/${id}`}
        backLabel="Back to bilty"
        note="Slip on A5."
      />
      <section className="mx-auto my-6 w-full max-w-[200mm] bg-white p-[8mm] text-[11.5px] leading-snug text-black print:my-0">
        <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-2">
          <div>
            <CompanyName company={company} className="text-xl font-extrabold" />
            {company.phone ? <p>Mob: {company.phone}</p> : null}
          </div>
          <div className="text-right">
            <p className="border-2 border-black px-2 py-0.5 text-[12px] font-extrabold uppercase">
              Delivery slip
            </p>
            <p className="mt-1 font-mono text-sm font-extrabold">{bilty.number}</p>
            <p>Bilty date: {day(bilty.biltyDate)}</p>
          </div>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1">
          <Box title="From → To">
            {bilty.originCity} → {bilty.destinationCity}
            {bilty.vehicleNumber
              ? ` · ${bilty.mode === 'RAIL' ? 'Train' : 'Vehicle'} ${bilty.vehicleNumber}`
              : ''}
          </Box>
          <Box title="Consignor">{bilty.consignor.name}</Box>
          <Box title="Consignee">
            {bilty.consignee.name}
            {bilty.consignee.mobile ? (
              <span className="block font-normal">{bilty.consignee.mobile}</span>
            ) : null}
          </Box>
          <Box title="Goods">
            {bilty.packages} × {bilty.packing ?? 'packages'}
            {bilty.contents ? `, ${bilty.contents}` : ''} · {formatKg(bilty.actualWeightGrams)}
          </Box>
          <Box title={toPay ? 'To Pay' : 'Payment'}>
            {toPay
              ? `${formatInr(bilty.totals.balancePaise + bilty.notesPaise)} · received ${formatInr(bilty.collectedPaise)}${
                  bilty.outstandingPaise
                    ? ` · due ${formatInr(bilty.outstandingPaise)}`
                    : ' · paid in full'
                }`
              : bilty.paymentType === 'PAID'
                ? 'Paid at booking'
                : 'Billed to account (TBB)'}
          </Box>
          <Box title="Delivered">
            {d.deliveredAt ? new Date(d.deliveredAt).toLocaleString('en-IN') : ''}
          </Box>
        </div>

        <p className="mt-4">
          Received the above goods in good order and condition, {bilty.packages}{' '}
          {bilty.packages === 1 ? 'package' : 'packages'}.
        </p>
        <div className="mt-3 grid grid-cols-3 gap-6">
          <div>
            <p className="text-[9px] font-bold uppercase text-slate-600">Receiver's name</p>
            <p className="mt-1 min-h-6 border-b border-slate-800 font-semibold">
              {d.receiverName ?? ''}
            </p>
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase text-slate-600">Mobile</p>
            <p className="mt-1 min-h-6 border-b border-slate-800 font-semibold">
              {d.receiverMobile ?? ''}
            </p>
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase text-slate-600">Signature and stamp</p>
            <div className="mt-1 h-12 border-b border-slate-800" />
          </div>
        </div>
        <div className="mt-8 text-right">
          <p className="font-semibold">For {company.legalName}</p>
          <div className="h-8" />
          <p className="inline-block border-t border-slate-800 px-6 text-[10px]">Delivered by</p>
        </div>
      </section>
    </div>
  );
}
