import {
  type CompanyProfileDto,
  type RequirementSheetDto,
  TRANSPORT_MODE_LABELS,
} from '@railivo/shared';
import { CompanyName } from '@/components/company-name';
import { formatKg } from '@/lib/amounts';
import { formatDay } from '@/lib/dates';

/**
 * Work given to a leaseholder or agent (decision 0036): route, date and goods, and the customer
 * only when the office chose to share them.
 */
export function RequirementSheet({
  s,
  company,
}: {
  s: RequirementSheetDto;
  company: CompanyProfileDto;
}) {
  const facts: [string, string | null][] = [
    ['From', s.from],
    ['To', s.to],
    ['By', TRANSPORT_MODE_LABELS[s.mode]],
    ['Wanted by', s.wantedBy ? formatDay(s.wantedBy) : null],
    ['Packages', s.packages ? String(s.packages) : null],
    ['Weight (about)', s.weightGrams ? formatKg(s.weightGrams) : null],
    ['Goods', s.goods],
    ['Pickup', s.pickup ? 'Yes, from the customer' : 'No, brought to the station'],
  ];
  return (
    <section className="share-manifest mx-auto w-full max-w-[200mm] bg-white p-[6mm] text-[11px] leading-snug text-black">
      <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-1.5">
        <div>
          <CompanyName company={company} className="text-xl font-extrabold" />
          {company.phone ? <p>Mob: {company.phone}</p> : null}
        </div>
        <div className="text-right">
          <p className="border-2 border-black px-2 py-0.5 text-[12px] font-extrabold uppercase">
            Work for you
          </p>
          <p className="mt-1 font-mono text-sm font-extrabold">{s.number}</p>
        </div>
      </div>
      <p className="mt-1.5 text-[12px] font-bold">For {s.assigneeName}</p>
      <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-4">
        {facts
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt className="text-[9px] uppercase text-slate-600">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
      </dl>
      {s.customer ? (
        <div className="mt-3 border-t border-black pt-2">
          <p className="text-[9px] uppercase text-slate-600">Customer</p>
          <p className="font-semibold">
            {s.customer.name}
            {s.customer.mobile ? ` · ${s.customer.mobile}` : ''}
          </p>
          {s.customer.pickupAddress ? <p>{s.customer.pickupAddress}</p> : null}
        </div>
      ) : null}
      {s.note ? (
        <p className="mt-3 border-t border-black pt-2">
          <span className="text-[9px] uppercase text-slate-600">Note: </span>
          {s.note}
        </p>
      ) : null}
      <p className="mt-3 text-[9px] text-slate-600">
        {s.customer
          ? 'Please confirm with the office before collecting.'
          : `Call ${company.brandName ?? company.legalName}${company.phone ? ` on ${company.phone}` : ''} to take this up; the office arranges the booking.`}
      </p>
    </section>
  );
}
