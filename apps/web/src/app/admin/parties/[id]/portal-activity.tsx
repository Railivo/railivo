import {
  type PartyAddressDto,
  type PortalRequestDto,
  REQUIREMENT_STATUS_LABELS,
} from '@railivo/shared';
import Link from 'next/link';
import { Badge, Card } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDateTime } from '@/lib/dates';

const TONE = { NEW: 'amber', ASSIGNED: 'blue', BOOKED: 'green', DECLINED: 'slate' } as const;

/**
 * What this customer does in their portal, for the office (decision 0049): their saved pickup
 * places and the requests they sent. Shown only when there is something.
 */
export async function PortalActivity({ partyId }: { partyId: string }) {
  const [places, requests] = await Promise.all([
    adminFetch<PartyAddressDto[]>(`/parties/${partyId}/addresses`).catch(
      () => [] as PartyAddressDto[],
    ),
    adminFetch<PortalRequestDto[]>(`/parties/${partyId}/requests`).catch(
      () => [] as PortalRequestDto[],
    ),
  ]);
  if (!places.length && !requests.length) return null;
  return (
    <div className="mt-6 grid max-w-3xl gap-6 md:grid-cols-2">
      {requests.length ? (
        <Card className="p-6">
          <h2 className="mb-3 font-semibold text-ink">Requests from their portal</h2>
          <ul className="space-y-2 text-sm">
            {requests.slice(0, 8).map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-2">
                <span className="min-w-0">
                  <Link
                    href={`/admin/requirements/${r.id}`}
                    className="font-mono font-semibold text-ink hover:underline"
                  >
                    {r.number}
                  </Link>
                  <span className="block truncate text-xs text-slate-500">
                    {r.route} · {formatDateTime(r.createdAt)}
                  </span>
                </span>
                <Badge tone={TONE[r.status]}>{REQUIREMENT_STATUS_LABELS[r.status]}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {places.length ? (
        <Card className="p-6">
          <h2 className="mb-3 font-semibold text-ink">Their saved pickup places</h2>
          <ul className="space-y-2 text-sm">
            {places.map((p) => (
              <li key={p.id}>
                <span className="font-medium text-ink">{p.label}</span>
                <span className="block text-xs text-slate-500">
                  {p.address} · {p.pincode}
                  {p.contactName || p.contactMobile
                    ? ` · ${[p.contactName, p.contactMobile].filter(Boolean).join(', ')}`
                    : ''}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
