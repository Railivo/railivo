import {
  formatInr,
  PORTAL_STAGE_LABELS,
  PORTAL_STAGES,
  type PortalBiltyRow,
  type PortalOverviewDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Tilt } from '@/components/motion';
import { EmptyState, LinkButton, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { ShipmentList } from './shipment-list';

export const metadata: Metadata = { title: 'Home' };

export default async function PortalHome() {
  const [o, recent] = await Promise.all([
    adminFetch<PortalOverviewDto>('/portal/overview'),
    adminFetch<PortalBiltyRow[]>('/portal/bilties'),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader
        title={o.customerName}
        description={`Your parcels with ${o.company.name}${o.company.phone ? ` · call ${o.company.phone}` : ''}.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <LinkButton href="/portal/addresses" variant="secondary">
              Saved places
            </LinkButton>
            <LinkButton href="/portal/book">Book a parcel</LinkButton>
          </div>
        }
      />
      {o.openRequests ? (
        <Link
          href="/portal/requests"
          className="block rounded-2xl bg-brand-50 px-4 py-3 text-sm text-brand-800 hover:bg-brand-100"
        >
          {o.openRequests === 1
            ? '1 request is being confirmed by the office.'
            : `${o.openRequests} requests are being confirmed by the office.`}{' '}
          <span className="font-semibold">See requests →</span>
        </Link>
      ) : null}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {PORTAL_STAGES.map((s) => (
          <Tilt key={s}>
            <Link
              href={`/portal/shipments?stage=${s}`}
              className={`block rounded-2xl p-4 shadow-soft transition hover:shadow-float ${
                s === 'ATTENTION' && o.counts[s] ? 'bg-red-50' : 'bg-white'
              }`}
            >
              <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
                {PORTAL_STAGE_LABELS[s]}
              </span>
              <span className="mt-1 block text-3xl font-extrabold tracking-tight text-ink tabular-nums">
                {o.counts[s]}
              </span>
              {s === 'DELIVERED' ? (
                <span className="text-xs text-slate-500">last 30 days</span>
              ) : null}
            </Link>
          </Tilt>
        ))}
      </div>
      {o.duePaise ? (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          You owe <strong>{formatInr(o.duePaise)}</strong> on bilties billed to you. Pay at delivery
          or ask {o.company.name} for the account details.
        </p>
      ) : null}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-ink">Latest</h2>
          <Link href="/portal/shipments" className="text-sm font-medium text-brand-700">
            All shipments
          </Link>
        </div>
        {recent.length ? (
          <ShipmentList rows={recent.slice(0, 8)} />
        ) : (
          <EmptyState title="No shipments yet">
            Bilties you send or receive with {o.company.name} appear here.
          </EmptyState>
        )}
      </section>
    </div>
  );
}
