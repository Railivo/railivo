import { can, type DispatchableBilty, type DispatchDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StatusBadge } from '@/app/admin/bilties/status-badge';
import { LoadingChargesCard } from '@/components/loading-charges-card';
import { Card, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { ApiError } from '@/lib/api';
import { formatDateTime, formatDay } from '@/lib/dates';
import { requireAdminUser } from '@/lib/session';
import { count } from '@/lib/text';
import { DispatchStatusBadge } from '../status-badge';
import {
  AddToDispatchForm,
  CancelDispatchForm,
  ReceiveAtHubForm,
  RemoveFromDispatchButton,
} from './dispatch-actions';

export const metadata: Metadata = { title: 'Hub dispatch' };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right text-slate-900">{children}</dd>
    </div>
  );
}

export default async function DispatchPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { user }] = await Promise.all([params, requireAdminUser()]);
  const d = await adminFetch<DispatchDto>(`/hub-dispatches/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const canEdit = can(user.permissions, 'loads', 'EDIT');
  const canCancel = can(user.permissions, 'loads', 'FULL') && d.status === 'SENT';
  const open = d.status === 'SENT' || d.status === 'RECEIVED';
  const onTheWay = d.items.filter((i) => !i.receivedAt);
  const atHub = d.items.filter((i) => i.receivedAt && !i.load);
  const more =
    open && canEdit
      ? await adminFetch<DispatchableBilty[]>(
          `/hub-dispatches/dispatchable?branchId=${d.branch.id}`,
        )
      : [];

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title={d.number}
        description={`To ${d.hub.name} hub (${d.hub.stations.map((s) => s.code).join(', ')}) · sent ${formatDay(d.sentOn)}`}
        back={{ href: '/admin/dispatches', label: 'Hub dispatches' }}
        actions={
          <div className="flex flex-wrap gap-2">
            <LinkButton
              href={`/print/dispatch/${d.id}`}
              variant="secondary"
              hint="A list of every bilty on this dispatch, with a Received column, to send with the driver."
            >
              Print dispatch list
            </LinkButton>
            {canEdit && d.status !== 'CANCELLED' ? (
              <LinkButton
                href={`/admin/dispatches/${d.id}/edit`}
                variant="secondary"
                hint="Change the vehicle, driver, transporter, loading agent, date or notes."
              >
                Edit details
              </LinkButton>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          {open && canEdit && onTheWay.length ? (
            <Card className="border-brand-200 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                Next step
              </p>
              <h2 className="mt-1 font-semibold text-slate-900">
                Confirm what reached the hub ({count(onTheWay.length, 'bilty', 'bilties')} on the
                way)
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Usually the loading agent does this from their login. Do it here if they tell you by
                phone.
              </p>
              <div className="mt-3">
                <ReceiveAtHubForm dispatchId={d.id} items={onTheWay} />
              </div>
            </Card>
          ) : null}
          {atHub.length ? (
            <Card className="p-5">
              <h2 className="font-semibold text-slate-900">
                {count(atHub.length, 'bilty', 'bilties')} at the hub, waiting for a train
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Make a load at {d.hub.stations.map((s) => s.code).join(' or ')} and add them: they
                appear in its list of bilties to add. The loading agent can also do this from their
                login.
              </p>
              {canEdit ? (
                <div className="mt-3">
                  <LinkButton href="/admin/loads/new">New load</LinkButton>
                </div>
              ) : null}
            </Card>
          ) : null}
        </div>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Details</p>
            <DispatchStatusBadge status={d.status} />
          </div>
          <dl className="mt-2 divide-y divide-slate-100">
            <Row label="Branch">{d.branch.code}</Row>
            <Row label="Hub">{d.hub.name}</Row>
            <Row label="Loading agent">
              {d.agent ? (
                <>
                  {d.agent.name}
                  <a href={`tel:${d.agent.phone}`} className="block text-xs text-brand-700">
                    {d.agent.phone}
                  </a>
                </>
              ) : (
                'Not decided'
              )}
            </Row>
            <Row label="Vehicle">{d.vehicleNumber ?? '–'}</Row>
            <Row label="Transporter">{d.transporter ?? '–'}</Row>
            <Row label="Driver">
              {d.driverMobile ? (
                <a href={`tel:${d.driverMobile}`} className="text-brand-700">
                  {d.driverMobile}
                </a>
              ) : (
                '–'
              )}
            </Row>
            <Row label="Received / loaded">
              {d.totals.received} / {d.totals.loaded} of {d.totals.bilties}
            </Row>
            {d.closedAt ? <Row label="All loaded">{formatDateTime(d.closedAt)}</Row> : null}
            {d.cancelledAt ? <Row label="Cancelled">{formatDateTime(d.cancelledAt)}</Row> : null}
            {d.notes ? <Row label="Notes">{d.notes}</Row> : null}
          </dl>
          {canCancel ? (
            <div className="mt-4">
              <CancelDispatchForm dispatchId={d.id} />
            </div>
          ) : null}
        </Card>
      </div>

      <section>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Bilties on this dispatch</h2>
          <p className="text-sm text-slate-500">
            {count(d.totals.bilties, 'bilty', 'bilties')} · {d.totals.packages} packages ·{' '}
            {formatKg(d.totals.chargeableWeightGrams)}
          </p>
        </div>
        <Table>
          <thead>
            <tr>
              <Th>Bilty no.</Th>
              <Th>Route</Th>
              <Th>Consignor → Consignee</Th>
              <Th className="text-right">Pkgs / weight</Th>
              <Th>At the hub</Th>
              <Th>Train</Th>
              <Th>Status</Th>
              {open && canEdit ? <Th /> : null}
            </tr>
          </thead>
          <tbody>
            {d.items.map((i) => (
              <tr key={i.biltyId} className="hover:bg-slate-50">
                <Td>
                  <Link
                    href={`/admin/bilties/${i.biltyId}`}
                    className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                  >
                    {i.number}
                  </Link>
                </Td>
                <Td className="font-mono text-xs">
                  {i.originCode ?? '?'} → {i.destinationCode ?? i.destination}
                </Td>
                <Td className="text-xs">
                  {i.consignorName} → {i.consigneeName}
                </Td>
                <Td className="text-right tabular-nums">
                  {i.packages}
                  <span className="block text-xs text-slate-500">
                    {formatKg(i.chargeableWeightGrams)}
                  </span>
                </Td>
                <Td className="text-xs">
                  {i.receivedAt ? (
                    <>
                      {formatDateTime(i.receivedAt)}
                      {i.receivedByName ? (
                        <span className="block text-slate-500">{i.receivedByName}</span>
                      ) : null}
                    </>
                  ) : (
                    <span className="font-medium text-amber-700">On the way</span>
                  )}
                </Td>
                <Td className="text-xs">
                  {i.load ? (
                    <Link
                      href={`/admin/loads/${i.load.id}`}
                      className="text-brand-700 hover:underline"
                    >
                      {i.load.trainNumber ? `Train ${i.load.trainNumber}` : i.load.number}
                    </Link>
                  ) : (
                    '–'
                  )}
                </Td>
                <Td>
                  <StatusBadge status={i.status} />
                </Td>
                {open && canEdit ? (
                  <Td className="text-right">
                    {i.load ? null : (
                      <RemoveFromDispatchButton
                        dispatchId={d.id}
                        biltyId={i.biltyId}
                        number={i.number}
                      />
                    )}
                  </Td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </Table>
      </section>

      <LoadingChargesCard
        target={{ dispatchId: d.id }}
        revalidate={`/admin/dispatches/${d.id}`}
        defaultAgentId={d.agent?.id}
        permissions={user.permissions}
        open={d.status !== 'CANCELLED'}
      />

      {open && canEdit && more.length ? (
        <Card className="p-5">
          <h2 className="mb-3 font-semibold text-slate-900">Add more bilties</h2>
          <AddToDispatchForm dispatchId={d.id} bilties={more} />
        </Card>
      ) : null}
    </div>
  );
}
