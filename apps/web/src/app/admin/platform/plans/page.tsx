import { formatInr, type PlanDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { Badge, Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { PlanForm } from '../platform-forms';

export const metadata: Metadata = { title: 'Plans' };

/** The plans companies subscribe to (decision 0072). */
export default async function PlansPage() {
  const plans = await adminFetch<PlanDto[]>('/platform/plans');
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Plans"
        description="What companies pay for Railivo and what they get. The three starting plans are only a suggestion: set the prices you want."
      />
      {plans.map((p) => (
        <Card key={p.code} className="space-y-3 p-5">
          <details>
            <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold text-slate-900">
                {p.name}{' '}
                <span className="font-mono text-xs font-normal text-slate-500">{p.code}</span>
              </span>
              <span className="flex items-center gap-2 text-sm text-slate-600">
                {formatInr(p.monthlyFeePaise)} a month · {p.includedBilties} bilties ·{' '}
                {formatInr(p.extraBiltyPaise)} each extra
                {p.isActive ? null : <Badge>Not offered</Badge>}
              </span>
            </summary>
            <div className="mt-4">
              <PlanForm p={p} />
            </div>
          </details>
        </Card>
      ))}
      <Card className="p-5">
        <h2 className="mb-3 font-semibold text-slate-900">New plan</h2>
        <PlanForm />
      </Card>
    </div>
  );
}
