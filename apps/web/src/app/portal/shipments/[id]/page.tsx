import {
  type BiltyWalletDto,
  CLAIM_KIND_LABELS,
  claimMessage,
  formatInr,
  PAYMENT_TYPE_LABELS,
  type PortalBiltyDto,
  type PortalClaimDto,
  SHIPMENT_STATUS_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ClaimStatusBadge } from '@/components/claim-status-badge';
import { Card, LinkButton, PageHeader } from '@/components/ui';
import { WalletPay } from '@/components/wallet-pay';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { ApiError } from '@/lib/api';
import { formatDateTime, formatDay } from '@/lib/dates';
import { PortalClaimForm } from '../../claims/claim-form';
import { portalPayFromWalletAction } from './wallet-actions';

export const metadata: Metadata = { title: 'Shipment' };

export default async function PortalShipment({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [b, allClaims, wallet] = await Promise.all([
    adminFetch<PortalBiltyDto>(`/portal/bilties/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<PortalClaimDto[]>('/portal/claims').catch(() => [] as PortalClaimDto[]),
    // Only bilties billed to this customer can be paid from their wallet (decision 0068).
    adminFetch<BiltyWalletDto | null>(`/portal/bilties/${id}/wallet`).catch(() => null),
  ]);
  const claims = allClaims.filter((c) => c.bilty.id === b.id);
  const openClaim = claims.some((c) => c.status === 'OPEN' || c.status === 'INVESTIGATING');
  const facts: [string, string | null][] = [
    ['From', b.consignorName],
    ['To', b.consigneeName],
    ['Booked', formatDay(b.biltyDate)],
    [
      'Goods',
      [`${b.packages} packages`, formatKg(b.chargeableWeightGrams), b.contents]
        .filter(Boolean)
        .join(' · '),
    ],
    ['Train', b.trainNumber],
    ['Expected by', b.expectedArrival ? formatDay(b.expectedArrival) : null],
    ['Payment', `${PAYMENT_TYPE_LABELS[b.paymentType]} · ${formatInr(b.grandTotalPaise)}`],
    ['You owe', b.duePaise ? formatInr(b.duePaise) : null],
  ];
  return (
    <div className="space-y-6">
      <PageHeader
        title={b.number}
        description={b.route}
        back={{ href: '/portal/shipments', label: 'Shipments' }}
        actions={
          b.direction === 'SENT' ? (
            <LinkButton
              href={`/portal/book?bilty=${b.id}`}
              hint="Opens a new booking with this route, goods and receiver filled in"
            >
              Book again
            </LinkButton>
          ) : null
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card className="p-5">
          <h2 className="mb-4 font-semibold text-ink">Journey</h2>
          <ol className="relative space-y-4 border-l-2 border-brand-200 pl-5">
            {b.timeline.map((t, i) => (
              <li key={`${t.status}-${t.at}`} className="relative">
                <span
                  className={`absolute top-1 -left-[27px] size-3 rounded-full ${
                    i === b.timeline.length - 1
                      ? 'bg-brand-600 ring-4 ring-brand-100'
                      : 'bg-brand-300'
                  }`}
                />
                <p className="text-sm font-semibold text-ink">{SHIPMENT_STATUS_LABELS[t.status]}</p>
                <p className="text-xs text-slate-500">{formatDateTime(t.at)}</p>
              </li>
            ))}
          </ol>
        </Card>
        <Card className="p-5">
          <dl className="space-y-3 text-sm">
            {facts
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">{k}</dt>
                  <dd className="font-medium text-ink">{v}</dd>
                </div>
              ))}
          </dl>
        </Card>
      </div>
      {wallet ? (
        <WalletPay w={wallet} who="customer" pay={portalPayFromWalletAction.bind(null, b.id)} />
      ) : null}
      {claims.length ? (
        <Card className="p-5">
          <h2 className="mb-3 font-semibold text-ink">Your claims on this shipment</h2>
          <ul className="space-y-2 text-sm">
            {claims.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start justify-between gap-2">
                <span>
                  <Link href="/portal/claims" className="font-mono font-semibold hover:underline">
                    {c.number}
                  </Link>{' '}
                  · {CLAIM_KIND_LABELS[c.kind]}
                  <span className="block text-xs text-slate-500">{claimMessage(c)}</span>
                </span>
                <ClaimStatusBadge status={c.status} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {openClaim ? null : (
        <Card className="p-5">
          <details>
            <summary className="cursor-pointer font-semibold text-ink">Report a problem</summary>
            <p className="mt-2 mb-4 text-sm text-slate-600">
              Arrived damaged, short or not at all? Tell us and our office will look into it.
            </p>
            <PortalClaimForm biltyId={b.id} />
          </details>
        </Card>
      )}
    </div>
  );
}
