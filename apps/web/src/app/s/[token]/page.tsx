import {
  formatInr,
  PAYMENT_TYPE_LABELS,
  PHOTO_CATEGORY_LABELS,
  type PublicShareDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BiltyCopy, upiQrSvg } from '@/components/bilty-copy';
import { BrandLogo } from '@/components/brand';
import { CompanyName } from '@/components/company-name';
import { QuotationDoc } from '@/components/quotation-doc';
import { formatKg } from '@/lib/amounts';
import { ApiError, apiFetch } from '@/lib/api';
import { currentSite } from '@/lib/site';
import { count } from '@/lib/text';
import { LeaseSheet } from './lease-sheet';
import { PrintButton } from './print-button';
import { RequirementSheet } from './requirement-sheet';

export const metadata: Metadata = {
  title: 'Shared document',
  robots: { index: false, follow: false },
};

/** The copy a recipient gets: the consignee's, or the first copy if there is none by that name. */
function copyFor(copies: string[]) {
  return copies.find((c) => /consignee/i.test(c)) ?? copies[0] ?? 'Copy';
}

/** A bilty or a load shared by private link, for customers and agents without a login. */
export default async function SharedPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let data: PublicShareDto | null = null;
  try {
    data = await apiFetch<PublicShareDto>(`/public/share/${encodeURIComponent(token)}`);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
  }

  if (!data) {
    return (
      <main className="mx-auto min-h-dvh max-w-xl px-4 py-10">
        <BrandLogo brand={(await currentSite()).brand} size={32} />
        <h1 className="mt-10 text-3xl font-extrabold tracking-tight text-ink">
          Link not available
        </h1>
        <p className="mt-2 text-slate-600">
          This link has expired or was withdrawn. Ask the sender for a new one, or{' '}
          <Link href="/track" className="font-medium text-brand-700 underline">
            track your parcel
          </Link>{' '}
          with the bilty number.
        </p>
      </main>
    );
  }

  const { company, load, bilties } = data;
  const copyName = copyFor(company.printCopies);
  const qrs = await Promise.all(bilties.map((b) => upiQrSvg(company, b)));
  const fields = (b: (typeof bilties)[number]) =>
    data.printFields.filter(
      (d) => b.customFields[d.key] !== undefined && b.customFields[d.key] !== null,
    );
  const cell = '[&>*]:border [&>*]:border-slate-800 [&>*]:px-1 [&>*]:py-0.5';

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <style>{`
        @page { size: A4; margin: 6mm; }
        @media print { .bilty-copy, .share-manifest { break-after: page; } .bilty-copy:last-child { break-after: auto; } }
      `}</style>
      <header className="sticky top-0 z-10 border-b border-black/5 bg-white/85 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-[200mm] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-ink">
              {company.brandName ?? company.legalName}
            </p>
            <p className="text-xs text-slate-500">
              {data.requirementSheet
                ? `Requirement ${data.requirementSheet.number}`
                : data.leaseSheet
                  ? `Load ${data.leaseSheet.number} for ${data.leaseSheet.leaseholderName}`
                  : data.quotation
                    ? `Quotation ${data.quotation.number}`
                    : load
                      ? `Load ${load.number} · ${count(bilties.length, 'bilty', 'bilties')}`
                      : `Bilty ${bilties[0]?.number}`}{' '}
              · link works until{' '}
              {new Date(data.expiresAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
            </p>
          </div>
          <PrintButton />
        </div>
      </header>

      <div className="space-y-6 py-6 print:space-y-0 print:py-0">
        {data.quotation ? (
          <QuotationDoc
            q={data.quotation}
            company={company}
            branch={data.branches.find((b) => b.id === data.quotation?.branch.id)}
          />
        ) : null}
        {data.photos.length ? (
          <section className="mx-auto w-full max-w-[200mm] rounded-2xl bg-white p-4 shadow-soft print:hidden">
            <p className="text-sm font-semibold text-ink">
              {load || data.leaseSheet ? 'Load photos' : 'Photos'} ({data.photos.length})
            </p>
            <p className="text-xs text-slate-500">Tap a photo to open it full size.</p>
            <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {data.photos.map((p) => (
                <li key={p.id}>
                  <a
                    href={p.url}
                    target="_blank"
                    rel="noreferrer"
                    className="relative block aspect-square overflow-hidden rounded-xl bg-slate-100"
                  >
                    {/* biome-ignore lint/performance/noImgElement: short-lived private links can't go through the image optimiser */}
                    <img
                      src={p.url}
                      alt={p.caption ?? PHOTO_CATEGORY_LABELS[p.category]}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pt-4 pb-1 text-[11px] font-semibold text-white">
                      {p.caption ?? PHOTO_CATEGORY_LABELS[p.category]}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {data.requirementSheet ? (
          <RequirementSheet s={data.requirementSheet} company={company} />
        ) : null}
        {data.leaseSheet ? <LeaseSheet s={data.leaseSheet} company={company} /> : null}
        {load ? (
          <section className="share-manifest mx-auto w-full max-w-[200mm] bg-white p-[6mm] text-[10.5px] leading-snug text-black">
            <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-1.5">
              <div>
                <CompanyName company={company} className="text-xl font-extrabold" />
                {company.phone ? <p>Mob: {company.phone}</p> : null}
              </div>
              <div className="text-right">
                <p className="border-2 border-black px-2 py-0.5 text-[12px] font-extrabold uppercase">
                  Loading manifest
                </p>
                <p className="mt-1 font-mono text-sm font-extrabold">{load.number}</p>
              </div>
            </div>
            <p className="mt-1">
              {load.originStation.code} → {load.destinationStation?.code ?? 'several'}
              {load.trainNumber ? ` · Train ${load.trainNumber}` : ''}
              {load.trainName ? ` ${load.trainName}` : ''}
            </p>
            <table className="mt-2 w-full border-collapse text-left">
              <thead>
                <tr className={`${cell} [&>*]:text-[9px] [&>*]:uppercase`}>
                  <th>#</th>
                  <th>Bilty no.</th>
                  <th>To</th>
                  <th>Consignee</th>
                  <th className="text-right">Pkgs</th>
                  <th className="text-right">Weight</th>
                  <th>Payment</th>
                </tr>
              </thead>
              <tbody>
                {load.bilties.map((b, i) => (
                  <tr key={b.id} className={cell}>
                    <td>{i + 1}</td>
                    <td className="font-mono font-semibold">{b.number}</td>
                    <td>{b.destinationCode ?? b.destination}</td>
                    <td>{b.consigneeName}</td>
                    <td className="text-right tabular-nums">{b.packages}</td>
                    <td className="text-right tabular-nums">{formatKg(b.chargeableWeightGrams)}</td>
                    <td>
                      {PAYMENT_TYPE_LABELS[b.paymentType]}
                      {b.paymentType === 'TO_PAY' ? ` ${formatInr(b.balancePaise)}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className={`${cell} font-bold`}>
                  <td colSpan={4}>Total: {count(load.totals.bilties, 'bilty', 'bilties')}</td>
                  <td className="text-right tabular-nums">{load.totals.packages}</td>
                  <td className="text-right tabular-nums">
                    {formatKg(load.totals.chargeableWeightGrams)}
                  </td>
                  <td>
                    {load.totals.toPayPaise ? `To Pay ${formatInr(load.totals.toPayPaise)}` : ''}
                  </td>
                </tr>
              </tfoot>
            </table>
          </section>
        ) : null}

        {bilties.map((b, i) => (
          <BiltyCopy
            key={b.id}
            bilty={b}
            company={company}
            branch={data.branches.find((x) => x.id === b.branch.id)}
            copyName={copyName}
            qrSvg={qrs[i] ?? null}
            fields={fields(b)}
            layout={data.printLayouts.bilty}
          />
        ))}
      </div>
    </div>
  );
}
