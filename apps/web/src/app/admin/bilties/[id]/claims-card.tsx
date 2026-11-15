import { CLAIM_KIND_LABELS, type ClaimDto, formatInr } from '@railivo/shared';
import Link from 'next/link';
import { ClaimStatusBadge } from '@/components/claim-status-badge';
import { Card, LinkButton } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDateTime } from '@/lib/dates';

/** Claims for damage, shortage or loss on this bilty (decision 0051). */
export async function ClaimsCard({ biltyId, canRaise }: { biltyId: string; canRaise: boolean }) {
  const claims = await adminFetch<ClaimDto[]>(`/claims?biltyId=${biltyId}`).catch(
    () => [] as ClaimDto[],
  );
  if (!claims.length && !canRaise) return null;
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Claims</p>
        {canRaise ? (
          <LinkButton
            href={`/admin/claims/new?bilty=${biltyId}`}
            variant="secondary"
            hint="Records damage, shortage or loss the customer reported on this shipment, to look into and settle or reject. The customer sees it in their portal."
          >
            Raise a claim
          </LinkButton>
        ) : null}
      </div>
      {claims.length ? (
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {claims.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <Link
                  href={`/admin/claims/${c.id}`}
                  className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                >
                  {c.number}
                </Link>{' '}
                <span className="text-slate-600">
                  {CLAIM_KIND_LABELS[c.kind]} · {formatDateTime(c.createdAt)}
                  {c.claimedPaise != null ? ` · asked ${formatInr(c.claimedPaise)}` : ''}
                </span>
              </span>
              <ClaimStatusBadge status={c.status} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-slate-500">None.</p>
      )}
    </Card>
  );
}
