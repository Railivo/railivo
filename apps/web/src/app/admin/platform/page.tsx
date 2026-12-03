import {
  formatInr,
  type PlanDto,
  type PlatformTenantDto,
  previousMonth,
  SUBSCRIPTION_STATUS_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDay } from '@/lib/dates';
import { DomainForm, TenantPlanForm } from './platform-forms';
import { ChargeMonthForm } from './wallet-forms';

export const metadata: Metadata = { title: 'Companies' };

const TONE = { TRIAL: 'blue', ACTIVE: 'green', SUSPENDED: 'red', CLOSED: 'slate' } as const;

/** Every company using Railivo, and its plan (decision 0072). */
export default async function PlatformPage() {
  const [tenants, plans] = await Promise.all([
    adminFetch<PlatformTenantDto[]>('/platform/tenants'),
    adminFetch<PlanDto[]>('/platform/plans'),
  ]);
  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title="Companies"
        description="Every company using Railivo: its plan and status, and how much it uses this month."
      />
      <Card className="p-5">
        <ChargeMonthForm
          lastMonth={previousMonth(
            new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7),
          )}
        />
      </Card>
      {tenants.map((t) => {
        const plan = plans.find((p) => p.code === t.plan?.code);
        return (
          <Card key={t.id} className="space-y-3 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold text-slate-900">
                {t.name}{' '}
                <span className="font-mono text-xs font-normal text-slate-500">{t.slug}</span>
              </h2>
              <span className="flex items-center gap-2">
                {t.isPlatform ? <Badge tone="blue">Platform</Badge> : null}
                <Badge tone={TONE[t.status]}>
                  {SUBSCRIPTION_STATUS_LABELS[t.status]}
                  {t.status === 'TRIAL' && t.trialEndsAt
                    ? ` until ${formatDay(t.trialEndsAt)}`
                    : ''}
                </Badge>
              </span>
            </div>
            <p className="text-sm text-slate-600">
              {t.plan ? `${t.plan.name} plan` : 'No plan'} · since {formatDay(t.createdAt)} ·{' '}
              {t.users} logins{plan?.maxUsers ? ` of ${plan.maxUsers}` : ''} · {t.branches} branches
              {plan?.maxBranches ? ` of ${plan.maxBranches}` : ''} · {t.biltiesThisMonth} bilties
              this month{plan ? ` of ${plan.includedBilties} included` : ''}
            </p>
            {t.isPlatform ? null : (
              <p className="text-sm">
                Wallet{' '}
                <span
                  className={`font-semibold tabular-nums ${t.overdue ? 'text-red-700' : 'text-slate-900'}`}
                >
                  {formatInr(t.walletBalancePaise)}
                </span>
                {t.overdue ? <span className="text-red-700"> · payment due</span> : null}
                {' · '}
                <Link
                  href={`/admin/platform/${t.id}`}
                  className="font-medium text-brand-700 hover:underline"
                >
                  Open wallet
                </Link>
              </p>
            )}
            {t.isPlatform ? null : <TenantPlanForm t={t} plans={plans} />}
            {t.isPlatform ? null : <DomainForm t={t} />}
          </Card>
        );
      })}
    </div>
  );
}
