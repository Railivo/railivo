import {
  type CompanyProfileDto,
  formatInr,
  type LeaseSheetDto,
  LOAD_STATUS_LABELS,
} from '@railivo/shared';
import { CompanyName } from '@/components/company-name';
import { formatKg } from '@/lib/amounts';
import { formatDay } from '@/lib/dates';
import { count } from '@/lib/text';

const cell = '[&>*]:border [&>*]:border-slate-800 [&>*]:px-1 [&>*]:py-0.5';

/**
 * A load as its leaseholder sees it (decision 0035): the train, space, paperwork and each
 * bilty's packages, weight and goods. Customers and freight are never on it.
 */
export function LeaseSheet({ s, company }: { s: LeaseSheetDto; company: CompanyProfileDto }) {
  const facts: [string, string | null][] = [
    ['From', s.from],
    ['To', s.to],
    ['Train', [s.trainNumber, s.trainName].filter(Boolean).join(' ') || null],
    ['Departure', s.departureDate ? formatDay(s.departureDate) : null],
    ['Compartment', s.compartment],
    ['Status', LOAD_STATUS_LABELS[s.status]],
    ['PWB no.', s.pwbNumber],
    [
      'MR',
      [s.mrNumber, s.mrAmountPaise != null ? formatInr(s.mrAmountPaise) : null]
        .filter(Boolean)
        .join(' · ') || null,
    ],
  ];
  return (
    <section className="share-manifest mx-auto w-full max-w-[200mm] bg-white p-[6mm] text-[10.5px] leading-snug text-black">
      <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-1.5">
        <div>
          <CompanyName company={company} className="text-xl font-extrabold" />
          {company.phone ? <p>Mob: {company.phone}</p> : null}
        </div>
        <div className="text-right">
          <p className="border-2 border-black px-2 py-0.5 text-[12px] font-extrabold uppercase">
            Load for leaseholder
          </p>
          <p className="mt-1 font-mono text-sm font-extrabold">{s.number}</p>
        </div>
      </div>
      <p className="mt-1.5 text-[12px] font-bold">{s.leaseholderName}</p>
      <dl className="mt-1 grid grid-cols-2 gap-x-6 gap-y-0.5 sm:grid-cols-4">
        {facts
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt className="text-[9px] uppercase text-slate-600">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
      </dl>
      <table className="mt-2 w-full border-collapse text-left">
        <thead>
          <tr className={`${cell} [&>*]:text-[9px] [&>*]:uppercase`}>
            <th>#</th>
            <th>Bilty no.</th>
            <th>To</th>
            <th>Goods</th>
            <th className="text-right">Pkgs</th>
            <th className="text-right">Weight</th>
          </tr>
        </thead>
        <tbody>
          {s.rows.map((r, i) => (
            <tr key={r.number} className={cell}>
              <td>{i + 1}</td>
              <td className="font-mono font-semibold">{r.number}</td>
              <td>{r.to}</td>
              <td>{[r.packing, r.contents].filter(Boolean).join(' · ')}</td>
              <td className="text-right tabular-nums">{r.packages}</td>
              <td className="text-right tabular-nums">{formatKg(r.chargeableWeightGrams)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className={`${cell} font-bold`}>
            <td colSpan={4}>Total: {count(s.totals.bilties, 'bilty', 'bilties')}</td>
            <td className="text-right tabular-nums">{s.totals.packages}</td>
            <td className="text-right tabular-nums">{formatKg(s.totals.chargeableWeightGrams)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="mt-2 text-[9px] text-slate-600">
        Questions about this load: call {company.brandName ?? company.legalName}
        {company.phone ? ` on ${company.phone}` : ''}.
      </p>
    </section>
  );
}
