import {
  type AgentDto,
  can,
  formatInr,
  type LeaseholderDto,
  REQUIREMENT_ASSIGNEE_LABELS,
  REQUIREMENT_SOURCE_LABELS,
  type RequirementDto,
  type RequirementHistoryEntry,
  type ShareLinkDto,
  TRANSPORT_MODE_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SharePanel } from '@/components/share-panel';
import { Card, LinkButton, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { ApiError } from '@/lib/api';
import { formatDateTime, formatDay } from '@/lib/dates';
import { requireAdminUser } from '@/lib/session';
import { RequirementStatusBadge } from '../status-badge';
import { AssignForm, DeclineForm, MoveButton } from './actions-panel';

export const metadata: Metadata = { title: 'Requirement' };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-3 py-1.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-slate-900">{children}</dd>
    </div>
  );
}

export default async function RequirementPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { user }] = await Promise.all([params, requireAdminUser()]);
  const r = await adminFetch<RequirementDto>(`/requirements/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const canEdit = can(user.permissions, 'bilties', 'EDIT');
  const open = r.status === 'NEW' || r.status === 'ASSIGNED';
  const [leaseholders, agents, links, history] = await Promise.all([
    canEdit && open
      ? adminFetch<LeaseholderDto[]>('/leaseholders').catch(() => [] as LeaseholderDto[])
      : Promise.resolve([] as LeaseholderDto[]),
    canEdit && open
      ? adminFetch<AgentDto[]>('/agents').catch(() => [] as AgentDto[])
      : Promise.resolve([] as AgentDto[]),
    r.status === 'ASSIGNED'
      ? adminFetch<ShareLinkDto[]>(`/share-links?kind=REQUIREMENT&id=${id}`).catch(
          () => [] as ShareLinkDto[],
        )
      : Promise.resolve([] as ShareLinkDto[]),
    adminFetch<RequirementHistoryEntry[]>(`/requirements/${id}/history`).catch(
      () => [] as RequirementHistoryEntry[],
    ),
  ]);
  const goods = [
    r.packages ? `${r.packages} packages` : null,
    r.weightGrams ? `about ${formatKg(r.weightGrams)}` : null,
    r.goods,
  ].filter(Boolean);

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title={r.number}
        description={`${r.route} · ${TRANSPORT_MODE_LABELS[r.mode]} · ${r.customerName}`}
        back={{ href: `/admin/requirements?status=${r.status}`, label: 'Requirements' }}
        actions={
          <>
            <RequirementStatusBadge status={r.status} />
            {canEdit && r.status === 'ASSIGNED' && r.assignee ? (
              <SharePanel
                kind="REQUIREMENT"
                id={id}
                title={`${r.number} for ${r.assignee.name}`}
                message={`${r.number} · ${r.route}${r.wantedBy ? ` · by ${formatDay(r.wantedBy)}` : ''}${goods.length ? ` · ${goods.join(', ')}` : ''}
Details of the work given to you:`}
                recipients={[
                  {
                    label: REQUIREMENT_ASSIGNEE_LABELS[r.assignee.type].toLowerCase(),
                    name: r.assignee.name,
                    mobile: r.assignee.mobile,
                  },
                ]}
                links={links}
                revalidate={`/admin/requirements/${id}`}
                buttonLabel={`Send to ${r.assignee.name}`}
                hint={
                  r.shareContact
                    ? 'Their link shows the route, date and goods, and the customer’s name, mobile and pickup address.'
                    : 'Their link shows the route, date and goods only; the customer stays with the office.'
                }
                primary
              />
            ) : null}
            {canEdit && open ? (
              <LinkButton
                href={`/admin/bilties/new?requirement=${id}`}
                variant={r.status === 'ASSIGNED' ? 'secondary' : 'primary'}
                hint="Opens a new bilty filled with this customer, route and goods. Saving it marks the requirement Booked."
              >
                Create bilty
              </LinkButton>
            ) : null}
            {canEdit && open ? (
              <LinkButton href={`/admin/requirements/${id}/edit`} variant="secondary">
                Edit
              </LinkButton>
            ) : null}
            {canEdit && r.status === 'ASSIGNED' ? (
              <MoveButton
                id={id}
                step="release"
                label="Take back"
                hint="Takes it back from the person it was given to; it goes back to New and their link stops working."
              />
            ) : null}
            {canEdit && r.status === 'DECLINED' ? (
              <MoveButton
                id={id}
                step="reopen"
                label="Reopen"
                hint="Puts it back in New, to assign and book after all."
              />
            ) : null}
          </>
        }
      />

      {r.status === 'BOOKED' && r.bilty ? (
        <p className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800">
          Booked as{' '}
          <Link href={`/admin/bilties/${r.bilty.id}`} className="font-semibold underline">
            {r.bilty.number}
          </Link>
          {r.bookedAt ? ` on ${formatDateTime(r.bookedAt)}` : ''}.
        </p>
      ) : null}
      {r.status === 'DECLINED' ? (
        <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">
          Declined: {r.declineReason}
        </p>
      ) : null}
      {r.status === 'NEW' && r.responseNote ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {r.responseNote}
          {r.respondedAt ? ` (${formatDateTime(r.respondedAt)})` : ''}. Give it to someone else.
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Card className="p-5">
          <dl className="divide-y divide-slate-100">
            <Row label="Route">
              {r.originStation ? `${r.originStation.code} · ${r.originStation.name}` : r.originCity}
              {' → '}
              {r.destinationStation
                ? `${r.destinationStation.code} · ${r.destinationStation.name}`
                : r.destinationCity}
            </Row>
            <Row label="By">{TRANSPORT_MODE_LABELS[r.mode]}</Row>
            {r.wantedBy ? <Row label="Wanted by">{formatDay(r.wantedBy)}</Row> : null}
            <Row label="Goods">{goods.length ? goods.join(' · ') : '—'}</Row>
            <Row label="Customer">
              {r.partyId ? (
                <Link href={`/admin/parties/${r.partyId}`} className="font-medium text-brand-700">
                  {r.customerName}
                </Link>
              ) : (
                r.customerName
              )}
              {r.customerMobile ? ` · ${r.customerMobile}` : ''}
              {r.customerEmail ? ` · ${r.customerEmail}` : ''}
            </Row>
            {r.declaredValuePaise != null ? (
              <Row label="Declared value">{formatInr(r.declaredValuePaise)}</Row>
            ) : null}
            {r.receiverName ? (
              <Row label="Receiver">
                {r.receiverName}
                {r.receiverMobile ? ` · ${r.receiverMobile}` : ''}
              </Row>
            ) : null}
            <Row label="Pickup">
              {r.pickup
                ? `${r.pickupAddress ?? ''}${r.pickupPincode ? ` · ${r.pickupPincode}` : ''}`
                : 'No, brought to the station'}
            </Row>
            {r.notes ? <Row label="Notes">{r.notes}</Row> : null}
            <Row label="Came by">
              {REQUIREMENT_SOURCE_LABELS[r.source]} · {formatDateTime(r.createdAt)}
              {r.createdByName ? ` · taken by ${r.createdByName}` : ''}
            </Row>
            <Row label="Office">{r.branch?.code ?? 'Not decided'}</Row>
            {r.assignee ? (
              <Row label="With">
                {REQUIREMENT_ASSIGNEE_LABELS[r.assignee.type]} {r.assignee.name}
                {r.assignedAt ? ` · since ${formatDateTime(r.assignedAt)}` : ''}
                {r.assignedByName ? ` · by ${r.assignedByName}` : ''}
                {r.assigneeResponse === 'ACCEPTED' ? (
                  <span className="mt-1 block font-medium text-green-700">
                    Accepted{r.respondedAt ? ` ${formatDateTime(r.respondedAt)}` : ''}
                    {r.responseNote ? `: ${r.responseNote}` : ''}
                  </span>
                ) : (
                  <span className="mt-1 block text-amber-800">Waiting for their answer</span>
                )}
                <span className="block text-xs text-slate-500">
                  {r.shareContact
                    ? 'Their link shows the customer’s contact.'
                    : 'Their link doesn’t show the customer.'}
                  {r.assignNote ? ` Note: ${r.assignNote}` : ''}
                </span>
              </Row>
            ) : null}
          </dl>
          {history.length ? (
            <div className="mt-6 border-t border-slate-100 pt-4">
              <h2 className="mb-3 text-sm font-semibold text-ink">History</h2>
              <ol className="relative space-y-3 border-l-2 border-slate-200 pl-4">
                {history.map((h) => (
                  <li key={`${h.at}-${h.what}`} className="relative text-sm">
                    <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full bg-brand-500" />
                    <p className="text-slate-900">{h.what}</p>
                    <p className="text-xs text-slate-500">
                      {h.who} · {formatDateTime(h.at)}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </Card>
        {canEdit && open ? (
          <div className="space-y-4">
            <AssignForm
              r={r}
              leaseholders={leaseholders
                .filter((l) => l.isActive)
                .map((l) => ({ value: `LEASEHOLDER:${l.id}`, label: l.name }))}
              agents={agents
                .filter((a) => a.isActive)
                .map((a) => ({
                  value: `AGENT:${a.id}`,
                  label: `${a.name}${a.stations.length ? ` (${a.stations.map((s) => s.code).join(', ')})` : ''}`,
                }))}
            />
            <DeclineForm id={id} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
