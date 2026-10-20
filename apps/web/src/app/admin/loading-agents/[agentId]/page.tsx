import {
  can,
  currentPeriod,
  formatInr,
  type LoadingStatement,
  PAYMENT_MODE_LABELS,
  previousPeriod,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  BillingCycleForm,
  CancelPaymentButton,
  ChargesTable,
  PayAgentForm,
} from '@/components/loading-charges';
import { Card, LinkButton, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import { requireAdminUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Loading agent statement' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default async function LoadingAgentPage({
  params,
  searchParams,
}: {
  params: Promise<{ agentId: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const [{ agentId }, q, { user }] = await Promise.all([params, searchParams, requireAdminUser()]);
  const period =
    q.from && q.to && DATE.test(q.from) && DATE.test(q.to) ? `?from=${q.from}&to=${q.to}` : '';
  const s = await adminFetch<LoadingStatement>(
    `/loading-agents/${agentId}/statement${period}`,
  ).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const canPay = can(user.permissions, 'loadingPayments', 'EDIT');
  const canCancel = can(user.permissions, 'loadingPayments', 'FULL');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const now = currentPeriod(s.billingCycle, today);
  const before = previousPeriod(s.billingCycle, now);
  const label = s.billingCycle === 'WEEKLY' ? 'week' : 'month';
  const link = (p: { from: string; to: string }) =>
    `/admin/loading-agents/${agentId}?from=${p.from}&to=${p.to}`;
  const chip = (p: { from: string; to: string }, text: string) => (
    <Link
      href={link(p)}
      aria-current={s.from === p.from && s.to === p.to ? 'page' : undefined}
      className={`rounded-full px-3 py-1 text-sm font-medium ${
        s.from === p.from && s.to === p.to
          ? 'bg-ink text-white shadow-float'
          : 'bg-white text-slate-700 shadow-soft hover:text-ink'
      }`}
    >
      {text}
    </Link>
  );

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title={s.agent.name}
        description={`Loading charges statement · ${formatDay(s.from)} – ${formatDay(s.to)}`}
        back={{ href: '/admin/loading-agents', label: 'Loading agents' }}
        actions={
          <LinkButton
            href={`/print/loading-statement/${agentId}?from=${s.from}&to=${s.to}`}
            target="_blank"
            variant="secondary"
            hint="Opens this statement on one A4 page, to print or save as PDF and send to the agent."
          >
            Print statement
          </LinkButton>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {chip(now, `This ${label}`)}
        {chip(before, `Last ${label}`)}
        <form
          className="flex flex-wrap items-center gap-1 text-sm"
          action={`/admin/loading-agents/${agentId}`}
        >
          <input
            type="date"
            name="from"
            defaultValue={s.from}
            aria-label="From"
            className="rounded-lg border border-slate-200 bg-white px-2 py-1"
          />
          –
          <input
            type="date"
            name="to"
            defaultValue={s.to}
            aria-label="To"
            className="rounded-lg border border-slate-200 bg-white px-2 py-1"
          />
          <button type="submit" className="rounded-full bg-white px-3 py-1 font-medium shadow-soft">
            Show
          </button>
        </form>
        {canPay ? (
          <div className="ml-auto">
            <BillingCycleForm agentId={agentId} cycle={s.billingCycle} />
          </div>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Owed at start
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{formatInr(s.openingPaise)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Charged · paid this period
          </p>
          <p className="mt-1 text-lg font-semibold tabular-nums">
            {formatInr(s.lines.reduce((x, l) => x + l.chargePaise, 0))} ·{' '}
            {formatInr(s.lines.reduce((x, l) => x + l.paymentPaise, 0))}
          </p>
        </Card>
        <Card className="border-amber-200 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
            Owed at end
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-ink">
            {formatInr(s.closingPaise)}
          </p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Card className="p-5">
          <h2 className="mb-3 font-semibold text-slate-900">Statement</h2>
          {s.lines.length === 0 ? (
            <p className="text-sm text-slate-500">
              No approved charges or payments in this period.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Details</th>
                    <th className="py-2 pr-3 text-right">Charge</th>
                    <th className="py-2 pr-3 text-right">Paid</th>
                    <th className="py-2 text-right">Owed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {s.lines.map((l) => (
                    <tr key={`${l.kind}-${l.id}`}>
                      <td className="py-2 pr-3 whitespace-nowrap">{formatDay(l.date)}</td>
                      <td className="py-2 pr-3">{l.description}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">
                        {l.chargePaise ? formatInr(l.chargePaise) : ''}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums text-rail">
                        {l.paymentPaise ? formatInr(l.paymentPaise) : ''}
                      </td>
                      <td className="py-2 text-right font-medium tabular-nums">
                        {formatInr(l.balancePaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {s.byType.length ? (
            <p className="mt-3 text-xs text-slate-500">
              By type: {s.byType.map((t) => `${t.type} ${formatInr(t.amountPaise)}`).join(' · ')}
            </p>
          ) : null}
        </Card>

        <div className="space-y-6">
          {canPay ? (
            <Card className="p-5">
              <h2 className="mb-3 font-semibold text-slate-900">
                Record a payment to {s.agent.name}
              </h2>
              <PayAgentForm agentId={agentId} owedPaise={Math.max(0, s.closingPaise)} />
            </Card>
          ) : null}
          {s.payments.length ? (
            <Card className="p-5">
              <h2 className="mb-2 font-semibold text-slate-900">Payments this period</h2>
              <ul className="divide-y divide-slate-100 text-sm">
                {s.payments.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-2 py-2">
                    <span className={p.cancelledAt ? 'text-slate-400 line-through' : ''}>
                      {formatDay(p.paidOn)} · {PAYMENT_MODE_LABELS[p.mode]}
                      {p.reference ? ` · ${p.reference}` : ''}
                      {p.cancelReason ? (
                        <span className="block text-xs no-underline">
                          Cancelled: {p.cancelReason}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-right">
                      <span className="block font-semibold tabular-nums">
                        {formatInr(p.amountPaise)}
                      </span>
                      {canCancel && !p.cancelledAt ? (
                        <CancelPaymentButton paymentId={p.id} agentId={agentId} />
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>

      {s.pending.length ? (
        <Card className="border-amber-200 p-5">
          <h2 className="mb-1 font-semibold text-slate-900">Waiting for approval</h2>
          <p className="mb-3 text-sm text-slate-600">Not on the statement until approved.</p>
          <ChargesTable
            charges={s.pending}
            canApprove={canPay}
            revalidate={`/admin/loading-agents/${agentId}`}
          />
        </Card>
      ) : null}
    </div>
  );
}
