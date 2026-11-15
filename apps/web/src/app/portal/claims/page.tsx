import {
  CLAIM_KIND_LABELS,
  CLAIM_STATUS_LABELS,
  claimMessage,
  formatInr,
  type PortalClaimDto,
  type PublicPhotoDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ClaimPhotos } from '@/components/claim-photos';
import { ClaimStatusBadge } from '@/components/claim-status-badge';
import { PhotoUploader } from '@/components/photos';
import { Card, EmptyState, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDateTime } from '@/lib/dates';
import { portalClaimPhotoAction } from './actions';

export const metadata: Metadata = { title: 'Claims' };

export default async function PortalClaims() {
  const claims = await adminFetch<PortalClaimDto[]>('/portal/claims');
  const photos = await Promise.all(
    claims.map((c) =>
      adminFetch<PublicPhotoDto[]>(`/portal/claims/${c.id}/photos`).catch(
        () => [] as PublicPhotoDto[],
      ),
    ),
  );
  return (
    <div className="space-y-6">
      <PageHeader
        title="Claims"
        description="Damage, shortage or loss you reported. To report one, open the shipment and choose Report a problem."
      />
      {claims.length === 0 ? (
        <EmptyState title="No claims">
          We hope it stays that way. If something arrives damaged or short, open the{' '}
          <Link href="/portal/shipments" className="font-medium text-brand-700">
            shipment
          </Link>{' '}
          and report it.
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {claims.map((c, i) => (
            <Card key={c.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-sm font-semibold text-ink">{c.number}</p>
                  <p className="text-xs text-slate-500">
                    {CLAIM_KIND_LABELS[c.kind]} ·{' '}
                    <Link
                      href={`/portal/shipments/${c.bilty.id}`}
                      className="font-mono hover:underline"
                    >
                      {c.bilty.number}
                    </Link>{' '}
                    · {formatDateTime(c.createdAt)}
                  </p>
                </div>
                <ClaimStatusBadge status={c.status} />
              </div>
              <p className="mt-3 text-sm text-slate-700">{c.description}</p>
              <p className="mt-3 text-sm font-medium text-ink">
                {claimMessage(c)}
                {c.status === 'SETTLED' && c.settledPaise != null
                  ? ` ${formatInr(c.settledPaise)}: ${c.resolution}${c.creditNote ? ` (credit note ${c.creditNote.number})` : ''}`
                  : c.status === 'REJECTED' && c.resolution
                    ? ` Reason: ${c.resolution}`
                    : ''}
              </p>
              {photos[i]?.length || c.status === 'OPEN' || c.status === 'INVESTIGATING' ? (
                <div className="mt-4 space-y-3">
                  {photos[i]?.length ? <ClaimPhotos photos={photos[i]} /> : null}
                  {c.status === 'OPEN' || c.status === 'INVESTIGATING' ? (
                    <PhotoUploader
                      target={{ kind: 'claim', id: c.id }}
                      defaultCategory="DAMAGE"
                      lockCategory
                      upload={portalClaimPhotoAction}
                    />
                  ) : null}
                </div>
              ) : null}
              {c.claimedPaise != null ? (
                <p className="mt-1 text-xs text-slate-500">
                  You claimed {formatInr(c.claimedPaise)} · {CLAIM_STATUS_LABELS[c.status]}
                </p>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
