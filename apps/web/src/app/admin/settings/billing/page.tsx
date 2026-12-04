import {
  type BillingDto,
  can,
  formatInr,
  type OnlinePaymentsStatusDto,
  PLAN_FEATURE_LABELS,
  PLAN_FEATURES,
  SUBSCRIPTION_STATUS_LABELS,
  type SubscriptionInvoiceDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import { SubscriptionInvoices } from '@/components/subscription-invoices';
import { TenantWalletStatement } from '@/components/tenant-wallet-statement';
import { Badge, Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDay } from '@/lib/dates';
import { requireAdminUser } from '@/lib/session';
import { PayOnline } from './pay-online';

export const metadata: Metadata = { title: 'Plan and billing' };

function monthName(m: string) {
  return new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

const limit = (n: number | null) => (n === null ? 'No limit' : String(n));

/** The company's Railivo plan, what it includes and this month's use (decision 0072). */
export default async function BillingPage() {
  const [b, online, { user }, invoices] = await Promise.all([
    adminFetch<BillingDto>('/billing'),
    adminFetch<OnlinePaymentsStatusDto>('/billing/online').catch(() => ({ enabled: false })),
    requireAdminUser(),
    adminFetch<SubscriptionInvoiceDto[]>('/billing/invoices').catch(
      () => [] as SubscriptionInvoiceDto[],
    ),
  ]);
  const p = b.plan;
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Plan and billing"
        description="Your Railivo plan, what it includes, and how much you have used this month."
      />
      <Card className="space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">
            {p ? `${p.name} plan` : 'No plan'}
          </h2>
          <Badge tone={b.status === 'ACTIVE' ? 'green' : b.status === 'TRIAL' ? 'blue' : 'red'}>
            {SUBSCRIPTION_STATUS_LABELS[b.status]}
            {b.status === 'TRIAL' && b.trialEndsAt ? ` until ${formatDay(b.trialEndsAt)}` : ''}
          </Badge>
        </div>
        {p ? (
          <>
            {p.description ? <p className="text-sm text-slate-600">{p.description}</p> : null}
            <p className="text-sm text-slate-700">
              {formatInr(p.monthlyFeePaise)} a month, including {p.includedBilties} bilties; then{' '}
              {formatInr(p.extraBiltyPaise)} a bilty.
            </p>
            <ul className="grid gap-1 text-sm sm:grid-cols-2">
              {PLAN_FEATURES.map((f) => (
                <li
                  key={f}
                  className={p.features.includes(f) ? 'text-slate-800' : 'text-slate-400'}
                >
                  {p.features.includes(f) ? '✓' : '–'} {PLAN_FEATURE_LABELS[f]}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-slate-600">
            You are not on a plan, so nothing is limited or charged.
          </p>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="mb-3 font-semibold text-slate-900">{monthName(b.usage.month)} so far</h2>
        <dl className="grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-slate-500">Bilties</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {b.usage.bilties}
              {p ? (
                <span className="text-sm text-slate-500"> of {p.includedBilties} included</span>
              ) : null}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Logins (office and agents)</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {b.usage.users}
              {p ? <span className="text-sm text-slate-500"> of {limit(p.maxUsers)}</span> : null}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Branches</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {b.usage.branches}
              {p ? (
                <span className="text-sm text-slate-500"> of {limit(p.maxBranches)}</span>
              ) : null}
            </dd>
          </div>
        </dl>
        {b.estimate ? (
          <p className="mt-4 text-sm text-slate-700">
            This month so far: {formatInr(b.estimate.feePaise)} plan
            {b.estimate.extraBilties
              ? ` + ${b.estimate.extraBilties} extra bilties ${formatInr(b.estimate.usagePaise)}`
              : ''}{' '}
            = <strong>{formatInr(b.estimate.totalPaise)}</strong>, plus 18% GST.
          </p>
        ) : null}
      </Card>
      <section className="space-y-2">
        <h2 className="font-semibold text-slate-900">Your wallet with Railivo</h2>
        <p className="text-sm text-slate-600">
          Your plan is charged from here on the 1st for the month before. To add money, pay Railivo
          and it will show here.
        </p>
        {online.enabled && !user.platform && can(user.permissions, 'settings', 'EDIT') ? (
          <PayOnline />
        ) : null}
        <TenantWalletStatement w={b.wallet} />
        <SubscriptionInvoices invoices={invoices} />
      </section>
    </div>
  );
}
