import { type CompanyProfileDto, formatInr, type LeaseholderAreaDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { LeaseSheet } from '@/app/s/[token]/lease-sheet';
import { RequirementSheet } from '@/app/s/[token]/requirement-sheet';
import { Card, EmptyState, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { RespondToWork } from './respond';

export const metadata: Metadata = { title: 'Your work' };

export default async function LeaseholderHome() {
  const a = await adminFetch<LeaseholderAreaDto>('/leaseholder-area/overview');
  // The sheets show the operator's name and number at the top, as on the links.
  const company = {
    legalName: a.company.name,
    brandName: a.company.name,
    phone: a.company.phone,
  } as CompanyProfileDto;
  return (
    <div className="space-y-8">
      <PageHeader
        title={a.leaseholderName}
        description={`Work and loads from ${a.company.name}${a.company.phone ? ` · call ${a.company.phone}` : ''}.`}
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Work for you
          </p>
          <p className="mt-1 text-3xl font-extrabold text-ink tabular-nums">{a.work.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Loads, 30 days
          </p>
          <p className="mt-1 text-3xl font-extrabold text-ink tabular-nums">{a.loads.length}</p>
        </Card>
        <Card className="col-span-2 p-4 sm:col-span-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            MR this month
          </p>
          <p className="mt-1 text-3xl font-extrabold text-ink tabular-nums">
            {formatInr(a.mrThisMonthPaise)}
          </p>
        </Card>
      </div>

      <section className="space-y-3">
        <h2 className="font-semibold text-ink">Work for you</h2>
        {a.work.length ? (
          a.work.map((w) => (
            <div key={w.id} className="space-y-3">
              <div className="overflow-x-auto rounded-2xl shadow-soft">
                <RequirementSheet s={w} company={company} />
              </div>
              <RespondToWork id={w.id} accepted={w.accepted} />
            </div>
          ))
        ) : (
          <EmptyState title="Nothing waiting">
            When {a.company.name} gives you a booking, it shows here.
          </EmptyState>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold text-ink">Your loads</h2>
        {a.loads.length ? (
          a.loads.map((l) => (
            <div key={l.number} className="overflow-x-auto rounded-2xl shadow-soft">
              <LeaseSheet s={l} company={company} />
            </div>
          ))
        ) : (
          <EmptyState title="No loads in the last 30 days">
            Loads on your leases show here with their train, packages and weight.
          </EmptyState>
        )}
      </section>
    </div>
  );
}
