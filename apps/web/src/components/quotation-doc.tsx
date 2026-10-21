import {
  type BranchDto,
  type CompanyProfileDto,
  formatInr,
  type QuotationDto,
  stateByCode,
  TRANSPORT_MODE_LABELS,
} from '@railivo/shared';
import { CompanyBlock, CompanyName } from '@/components/company-name';

const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN');

/** A quotation on A4, for the print page and shared links (docs/PLAN.md 5.11). */
export function QuotationDoc({
  q,
  company,
  branch,
}: {
  q: QuotationDto;
  company: CompanyProfileDto;
  branch: BranchDto | undefined;
}) {
  const cell = '[&>*]:border [&>*]:border-slate-800 [&>*]:px-1.5 [&>*]:py-1';
  const terms = (company.terms ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return (
    <section className="mx-auto w-full max-w-[200mm] bg-white p-[8mm] text-[11px] leading-snug text-black">
      <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-2">
        <CompanyBlock company={company}>
          <CompanyName company={company} className="text-xl font-extrabold" />
          {company.brandName && company.brandName !== company.legalName ? (
            <p className="text-[10px] font-semibold">a product of {company.legalName}</p>
          ) : null}
          {company.tagline ? <p className="italic">{company.tagline}</p> : null}
          {branch?.address ? <p className="whitespace-pre-line">{branch.address}</p> : null}
          <p>
            {[branch?.city, branch ? stateByCode(branch.stateCode)?.name : null]
              .filter(Boolean)
              .join(', ')}
            {company.phone ? ` · Mob: ${company.phone}` : ''}
            {company.email ? ` · ${company.email}` : ''}
          </p>
        </CompanyBlock>
        <div className="text-right">
          <p className="border-2 border-black px-2 py-0.5 text-[12px] font-extrabold uppercase">
            Quotation
          </p>
          <p className="mt-1 font-mono text-sm font-extrabold">{q.number}</p>
          <p>Date: {day(q.quoteDate)}</p>
          <p className="font-semibold">Valid until: {day(q.validUntil)}</p>
        </div>
      </div>

      <div className="mt-3">
        <p className="text-[9px] font-bold uppercase text-slate-600">To</p>
        <p className="text-[12.5px] font-bold">{q.customerName}</p>
        {q.customerAddress ? <p className="whitespace-pre-line">{q.customerAddress}</p> : null}
        <p>{[q.customerMobile, q.customerEmail].filter(Boolean).join(' · ')}</p>
      </div>

      <p className="mt-3">
        Thank you for your enquiry. Our rates for transport by{' '}
        {TRANSPORT_MODE_LABELS[q.mode].toLowerCase()}:
      </p>
      <table className="mt-2 w-full border-collapse text-left">
        <thead>
          <tr className={`${cell} [&>*]:text-[9px] [&>*]:uppercase`}>
            <th>#</th>
            <th>From</th>
            <th>To</th>
            <th>Details</th>
            <th className="text-right">Rate</th>
            <th className="text-right">Minimum</th>
          </tr>
        </thead>
        <tbody>
          {q.lines.map((l, i) => (
            <tr key={l.id} className={cell}>
              <td>{i + 1}</td>
              <td className="font-semibold">
                {l.originCity}
                {l.originStation ? ` (${l.originStation.code})` : ''}
              </td>
              <td className="font-semibold">
                {l.destinationCity}
                {l.destinationStation ? ` (${l.destinationStation.code})` : ''}
              </td>
              <td>{l.description ?? ''}</td>
              <td className="text-right font-bold tabular-nums">
                {l.rateBasis === 'FIXED'
                  ? `${formatInr(l.fixedAmountPaise ?? 0)} fixed`
                  : `${formatInr(l.ratePerKgPaise ?? 0)} / kg`}
              </td>
              <td className="text-right tabular-nums">
                {l.rateBasis === 'PER_KG' && l.minChargePaise ? formatInr(l.minChargePaise) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="mt-2 list-disc pl-4 text-[10px]">
        <li>Chargeable weight is the actual weight rounded up to the next kg.</li>
        <li>
          GST is extra, as applicable. Extra charges (hamali, packing, door delivery…) only where
          used.
        </li>
        <li>Rates are valid for bookings until {day(q.validUntil)}.</li>
      </ul>
      {q.notes ? <p className="mt-2 whitespace-pre-line">{q.notes}</p> : null}
      {terms.length ? (
        <ol className="mt-2 list-decimal pl-4 text-[8.5px] leading-tight">
          {terms.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
      ) : null}

      <div className="mt-10 text-right">
        <p className="font-semibold">For {company.legalName}</p>
        <div className="h-10" />
        <p className="inline-block border-t border-slate-800 px-6 text-[9px]">
          Authorised signatory{q.createdByName ? ` (${q.createdByName})` : ''}
        </p>
      </div>
    </section>
  );
}
