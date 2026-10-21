import { type CompanyProfileDto, formatInr, type LoadingStatement } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PrintToolbar } from '@/app/print/bilty/[id]/print-toolbar';
import { CompanyName } from '@/components/company-name';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requirePermission } from '@/lib/session';

export const metadata: Metadata = { title: 'Loading statement' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN');

/** A loading agent's statement on A4, to send to them. */
export default async function PrintLoadingStatementPage({
  params,
  searchParams,
}: {
  params: Promise<{ agentId: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  await requirePermission(['loadingPayments', 'VIEW']);
  const [{ agentId }, q] = await Promise.all([params, searchParams]);
  const period =
    q.from && q.to && DATE.test(q.from) && DATE.test(q.to) ? `?from=${q.from}&to=${q.to}` : '';
  const [s, company] = await Promise.all([
    adminFetch<LoadingStatement>(`/loading-agents/${agentId}/statement${period}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<CompanyProfileDto>('/settings/company'),
  ]);
  const cell = '[&>*]:border [&>*]:border-slate-800 [&>*]:px-1.5 [&>*]:py-0.5';

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <style>{'@page { size: A4; margin: 10mm; }'}</style>
      <PrintToolbar
        backHref={`/admin/loading-agents/${agentId}?from=${s.from}&to=${s.to}`}
        backLabel="Back to statement"
        note="Statement on A4."
      />
      <section className="mx-auto my-6 w-full max-w-[200mm] bg-white p-[8mm] text-[11px] leading-snug text-black print:my-0">
        <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-2">
          <div>
            <CompanyName company={company} className="text-xl font-extrabold" />
            {company.phone ? <p>Mob: {company.phone}</p> : null}
          </div>
          <div className="text-right">
            <p className="border-2 border-black px-2 py-0.5 text-[12px] font-extrabold uppercase">
              Loading charges statement
            </p>
            <p className="mt-1 font-semibold">
              {day(s.from)} – {day(s.to)}
            </p>
          </div>
        </div>
        <p className="mt-2 text-sm">
          <strong>{s.agent.name}</strong> · {s.agent.phone}
        </p>

        <table className="mt-3 w-full border-collapse text-left">
          <thead>
            <tr className={`${cell} [&>*]:text-[9px] [&>*]:uppercase`}>
              <th>Date</th>
              <th>Details</th>
              <th className="text-right">Charge</th>
              <th className="text-right">Paid</th>
              <th className="text-right">Owed</th>
            </tr>
          </thead>
          <tbody>
            <tr className={cell}>
              <td>{day(s.from)}</td>
              <td>Owed at start of period</td>
              <td />
              <td />
              <td className="text-right tabular-nums">{formatInr(s.openingPaise)}</td>
            </tr>
            {s.lines.map((l) => (
              <tr key={`${l.kind}-${l.id}`} className={cell}>
                <td>{day(l.date)}</td>
                <td>{l.description}</td>
                <td className="text-right tabular-nums">
                  {l.chargePaise ? formatInr(l.chargePaise) : ''}
                </td>
                <td className="text-right tabular-nums">
                  {l.paymentPaise ? formatInr(l.paymentPaise) : ''}
                </td>
                <td className="text-right tabular-nums">{formatInr(l.balancePaise)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className={`${cell} font-bold`}>
              <td colSpan={4}>Owed at end of period</td>
              <td className="text-right tabular-nums">{formatInr(s.closingPaise)}</td>
            </tr>
          </tfoot>
        </table>
        {s.byType.length ? (
          <p className="mt-2">
            By type: {s.byType.map((t) => `${t.type} ${formatInr(t.amountPaise)}`).join(' · ')}
          </p>
        ) : null}
        {s.pending.length ? (
          <p className="mt-2 text-slate-700">
            Not included, waiting for approval: {s.pending.length} charge
            {s.pending.length === 1 ? '' : 's'} totalling{' '}
            {formatInr(s.pending.reduce((x, c) => x + c.amountPaise, 0))}.
          </p>
        ) : null}

        <div className="mt-12 grid grid-cols-2 gap-10 text-center text-[9px]">
          <p className="border-t border-slate-800 pt-1">For {company.legalName}</p>
          <p className="border-t border-slate-800 pt-1">Agent</p>
        </div>
      </section>
    </div>
  );
}
