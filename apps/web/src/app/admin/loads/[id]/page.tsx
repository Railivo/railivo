import {
  can,
  formatInr,
  type LeaseholderDto,
  LOAD_BOOKING_TYPE_LABELS,
  type LoadDto,
  type LoadStatus,
  PAYMENT_TYPE_LABELS,
  type PhotoDto,
  type ShareLinkDto,
  type ShipmentStatus,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StatusBadge } from '@/app/admin/bilties/status-badge';
import { CustomFieldValues } from '@/components/custom-field-values';
import { LoadingChargesCard } from '@/components/loading-charges-card';
import { PhotoGrid, PhotoUploader } from '@/components/photos';
import { SharePanel } from '@/components/share-panel';
import { Card, EmptyState, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { ApiError } from '@/lib/api';
import { customFieldsFor } from '@/lib/custom-fields';
import { formatDateTime, formatDay } from '@/lib/dates';
import { requireAdminUser } from '@/lib/session';
import { count } from '@/lib/text';
import { checklistsFor } from '@/lib/workflow';
import { LoadStatusBadge } from '../status-badge';
import {
  AddBiltiesForm,
  type EligibleBilty,
  EwayForm,
  MarkLoadedForm,
  MissedTrainForm,
  ReceiveForm,
  RemoveBiltyButton,
  StepForm,
  TrainLateForm,
} from './load-actions';

export const metadata: Metadata = { title: 'Load' };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right text-slate-900">{children}</dd>
    </div>
  );
}

function Step({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="border-brand-200 p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Next step</p>
      <h2 className="mt-1 font-semibold text-slate-900">{title}</h2>
      <div className="mt-3">{children}</div>
    </Card>
  );
}

/** What a load's next step makes of its bilties, for the company's checklists. */
const NEXT_BILTY_STATUS: Partial<Record<LoadStatus, ShipmentStatus>> = {
  OPEN: 'HANDED_TO_RAIL',
  LOADED: 'IN_TRANSIT',
  IN_TRANSIT: 'ARRIVED_AT_DESTINATION',
  ARRIVED: 'RECEIVED_AT_DESTINATION',
};

async function NextStep({ load }: { load: LoadDto }) {
  const target = NEXT_BILTY_STATUS[load.status];
  const lists = target ? await checklistsFor(target) : [];
  const id = load.id;
  if (load.status === 'OPEN') {
    return (
      <Step title="Add bilties, then mark the load loaded">
        {load.bilties.length === 0 ? (
          <p className="text-sm text-slate-600">Add the bilties going on this train below.</p>
        ) : (
          <>
            <p className="mb-3 text-sm text-slate-600">
              When the leaseholder or agent confirms the parcels are in the train, mark it loaded.
              The train number can be entered afterwards.
            </p>
            <MarkLoadedForm loadId={id} checklists={lists} />
          </>
        )}
      </Step>
    );
  }
  if (load.status === 'LOADED') {
    return (
      <Step title={load.trainNumber ? 'Mark the train departed' : 'Enter the train number'}>
        {load.trainNumber ? (
          <StepForm
            loadId={id}
            step="departed"
            checklists={lists}
            label="Mark in transit"
            hint="Use when the train has left. Every bilty on the load becomes 'In transit' and tracking starts."
          />
        ) : (
          <>
            <p className="mb-3 text-sm text-slate-600">
              The train number is needed for tracking and before the load can go in transit.
            </p>
            <LinkButton
              href={`/admin/loads/${id}/edit`}
              hint="Opens the load to type the train number, name and departure date. It is copied to every bilty on the load."
            >
              Enter train details
            </LinkButton>
          </>
        )}
      </Step>
    );
  }
  if (load.status === 'IN_TRANSIT') {
    return (
      <Step title="Mark arrived when the train reaches the destination">
        <StepForm
          loadId={id}
          step="arrived"
          checklists={lists}
          label="Mark arrived"
          hint="Use when the train reaches the destination. Bilties become 'Arrived'; the destination agent then confirms each one is received."
        />
      </Step>
    );
  }
  if (load.status === 'ARRIVED') {
    const waiting = load.bilties.filter((b) => b.status === 'ARRIVED_AT_DESTINATION');
    if (waiting.length === 0) return null;
    return (
      <Step title="Receive bilties at the destination">
        <ReceiveForm
          key={waiting.map((b) => b.id).join()}
          loadId={id}
          bilties={waiting}
          checklists={lists}
        />
      </Step>
    );
  }
  return null;
}

export default async function LoadPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { user }] = await Promise.all([params, requireAdminUser()]);
  const fields = await customFieldsFor('LOAD');
  const load = await adminFetch<LoadDto>(`/loads/${id}`).catch((error) => {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  });
  const canEdit = can(user.permissions, 'loads', 'EDIT');
  const canCancel = can(user.permissions, 'loads', 'FULL');
  const open = load.status === 'OPEN';
  const eligible =
    open && canEdit ? await adminFetch<EligibleBilty[]>(`/loads/${id}/eligible-bilties`) : [];
  const ewayPending = load.bilties.filter((b) => b.ewayBillNumber && !b.ewayUpdatedAt);
  const onLease = load.bookingType === 'LEASE' && !!load.leaseholder;
  const [links, photos, leaseLinks, holder] = await Promise.all([
    adminFetch<ShareLinkDto[]>(`/share-links?kind=LOAD&id=${id}`).catch(() => [] as ShareLinkDto[]),
    adminFetch<PhotoDto[]>(`/photos?loadId=${id}`).catch(() => [] as PhotoDto[]),
    onLease
      ? adminFetch<ShareLinkDto[]>(`/share-links?kind=LEASE_LOAD&id=${id}`).catch(
          () => [] as ShareLinkDto[],
        )
      : Promise.resolve([] as ShareLinkDto[]),
    onLease && load.leaseholder
      ? adminFetch<LeaseholderDto>(`/leaseholders/${load.leaseholder.id}`).catch(() => null)
      : Promise.resolve(null),
  ]);
  const agents = [
    load.destinationAgent
      ? {
          label: `agent at ${load.destinationStation?.code ?? 'destination'}`,
          name: load.destinationAgent.name,
          mobile: load.destinationAgent.phone,
        }
      : null,
    load.originAgent
      ? {
          label: `agent at ${load.originStation.code}`,
          name: load.originAgent.name,
          mobile: load.originAgent.phone,
        }
      : null,
  ].filter((a): a is NonNullable<typeof a> => !!a);

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader
        title={load.number}
        description={
          <>
            {load.originStation.code} → {load.destinationStation?.code ?? 'several stations'}
            {load.trainNumber ? ` · Train ${load.trainNumber}` : ''}
            {load.trainName ? ` ${load.trainName}` : ''}
            {load.departureDate ? ` · ${formatDay(load.departureDate)}` : ''}
          </>
        }
        back={{ href: '/admin/loads', label: 'Loads' }}
        actions={
          <>
            <LoadStatusBadge status={load.status} />
            {load.bilties.length && load.status !== 'CANCELLED' ? (
              <SharePanel
                kind="LOAD"
                id={id}
                title={`Load ${load.number}`}
                message={`${load.number} · ${load.originStation.code} → ${load.destinationStation?.code ?? 'several'}${load.trainNumber ? ` · Train ${load.trainNumber}` : ''} · ${load.totals.bilties} bilties, ${load.totals.packages} pkgs
${photos.length ? `Manifest, every LR and ${photos.length} load photo${photos.length === 1 ? '' : 's'}:` : 'Manifest and every LR:'}`}
                recipients={agents}
                links={links}
                revalidate={`/admin/loads/${id}`}
                buttonLabel="Send to agent"
                primary
              />
            ) : null}
            {onLease && load.leaseholder && load.bilties.length && load.status !== 'CANCELLED' ? (
              <SharePanel
                kind="LEASE_LOAD"
                id={id}
                title={`Load ${load.number} for ${load.leaseholder.name}`}
                message={`${load.number} · ${load.originStation.code} → ${load.destinationStation?.code ?? 'several'}${load.trainNumber ? ` · Train ${load.trainNumber}` : ''}${load.departureDate ? ` · ${formatDay(load.departureDate)}` : ''} · ${load.totals.packages} pkgs, ${formatKg(load.totals.chargeableWeightGrams)}
Load details for your lease (no customer details):`}
                recipients={[
                  {
                    label: 'leaseholder',
                    name: holder?.contactName ?? load.leaseholder.name,
                    mobile: holder?.phone ?? null,
                  },
                ]}
                links={leaseLinks}
                revalidate={`/admin/loads/${id}`}
                buttonLabel="Send to leaseholder"
                hint="For the leaseholder: the train, date, compartment, MR and each bilty's packages, weight and goods. Consignors, consignees, freight and To Pay are left out."
              />
            ) : null}
            {load.bilties.length ? (
              <LinkButton
                href={`/print/load/${id}`}
                target="_blank"
                variant="secondary"
                hint="Opens the manifest (every bilty, packages, weight, To Pay) in a new tab, to print or save as PDF for the leaseholder and railway."
              >
                Print manifest
              </LinkButton>
            ) : null}
            {load.bilties.length ? (
              <LinkButton
                href={`/print/stickers/load/${id}`}
                target="_blank"
                variant="secondary"
                hint={`Prints a marking sticker for each of the ${load.totals.packages} packages on this load, bilty by bilty, up to 20 on an A4 page.`}
              >
                Stickers
              </LinkButton>
            ) : null}
            {canEdit && load.status !== 'CANCELLED' ? (
              <LinkButton
                href={`/admin/loads/${id}/edit`}
                variant="secondary"
                hint="Change the train, booking, agents, PWB / MR or notes. Bilties are added and removed further down this page."
              >
                Edit
              </LinkButton>
            ) : null}
          </>
        }
      />

      <Card className="space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Load photos ({photos.length})
          </p>
          <p className="text-xs text-slate-500">
            Sent to the agent with the manifest and LRs when you use “Send to agent”.
          </p>
        </div>
        {canEdit && load.status !== 'CANCELLED' ? (
          <PhotoUploader target={{ kind: 'load', id }} defaultCategory="LOADING" />
        ) : null}
        <PhotoGrid
          photos={photos}
          userId={user.id}
          canRemoveAny={can(user.permissions, 'bilties', 'FULL')}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          {canEdit ? <NextStep load={load} /> : null}
          {canEdit &&
          load.trainNumber &&
          load.bilties.length &&
          (load.status === 'OPEN' || load.status === 'LOADED') ? (
            <Card className="p-5">
              <details>
                <summary className="cursor-pointer font-semibold text-slate-900">
                  Missed the train?
                </summary>
                <p className="mt-2 mb-3 text-sm text-slate-600">
                  If train {load.trainNumber} went without these parcels, move the load to the next
                  train. Customers hear the new train and date.
                </p>
                <MissedTrainForm loadId={id} />
              </details>
            </Card>
          ) : null}
          {canEdit &&
          load.bilties.length &&
          (load.status === 'LOADED' || load.status === 'IN_TRANSIT') ? (
            <Card className="p-5">
              <details>
                <summary className="cursor-pointer font-semibold text-slate-900">
                  Train running late?
                </summary>
                <p className="mt-2 mb-3 text-sm text-slate-600">
                  {load.expectedArrivalDate
                    ? `Expected at the destination on ${formatDay(load.expectedArrivalDate)}. `
                    : ''}
                  Set the new date and customers hear about the delay.
                </p>
                <TrainLateForm loadId={id} current={load.expectedArrivalDate} />
              </details>
            </Card>
          ) : null}
          {canEdit && ewayPending.length && !open ? (
            <Card className="border-amber-200 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                E-way bills
              </p>
              <h2 className="mt-1 font-semibold text-slate-900">
                Update transport details on {ewayPending.length} e-way{' '}
                {ewayPending.length === 1 ? 'bill' : 'bills'}
              </h2>
              <p className="mt-1 mb-3 text-sm text-slate-600">
                Enter train {load.trainNumber ?? '(number not entered yet)'} on the e-way bill
                portal, then tick them here.
              </p>
              <EwayForm
                key={ewayPending.map((b) => b.id).join()}
                bilties={ewayPending}
                revalidate={`/admin/loads/${id}`}
              />
            </Card>
          ) : null}
        </div>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Details</p>
          <dl className="mt-2 divide-y divide-slate-100">
            <Row label="Branch">{load.branch.code}</Row>
            <Row label="Loading station">
              {load.originStation.code} · {load.originStation.name}
            </Row>
            <Row label="Destination">
              {load.destinationStation
                ? `${load.destinationStation.code} · ${load.destinationStation.name}`
                : 'Several / not fixed'}
            </Row>
            <Row label="Booked by">{LOAD_BOOKING_TYPE_LABELS[load.bookingType]}</Row>
            {load.bookingType === 'LEASE' ? (
              <Row label="Leaseholder">{load.leaseholder?.name ?? '–'}</Row>
            ) : (
              <Row label="Railway freight">
                {load.railwayFreightPaise != null ? formatInr(load.railwayFreightPaise) : '–'}
              </Row>
            )}
            <Row label="Agent at loading">
              {load.originAgent ? `${load.originAgent.name} · ${load.originAgent.phone}` : '–'}
            </Row>
            <Row label="Agent at destination">
              {load.destinationAgent
                ? `${load.destinationAgent.name} · ${load.destinationAgent.phone}`
                : '–'}
            </Row>
            <Row label="PWB / RR">{load.pwbNumber ?? '–'}</Row>
            {load.bookingType === 'LEASE' ? (
              <Row label="MR">
                {load.mrNumber ?? '–'}
                {load.mrAmountPaise != null ? ` · ${formatInr(load.mrAmountPaise)}` : ''}
              </Row>
            ) : null}
            {load.loadedAt ? (
              <Row label="Loaded">
                {formatDateTime(load.loadedAt)}
                {load.loadedReportedBy ? (
                  <span className="block text-xs text-slate-500">
                    Confirmed by {load.loadedReportedBy}
                  </span>
                ) : null}
              </Row>
            ) : null}
            {load.expectedArrivalDate ? (
              <Row label="Expected arrival">{formatDay(load.expectedArrivalDate)}</Row>
            ) : null}
            {load.departedAt ? <Row label="Departed">{formatDateTime(load.departedAt)}</Row> : null}
            {load.arrivedAt ? <Row label="Arrived">{formatDateTime(load.arrivedAt)}</Row> : null}
            {load.notes ? <Row label="Notes">{load.notes}</Row> : null}
          </dl>
        </Card>
      </div>

      <CustomFieldValues defs={fields} values={load.customFields} />

      <LoadingChargesCard
        target={{ loadId: id }}
        revalidate={`/admin/loads/${id}`}
        defaultAgentId={load.originAgent?.id}
        permissions={user.permissions}
        open={load.status !== 'CANCELLED'}
      />

      <section>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Bilties on this load</h2>
          <p className="text-sm text-slate-500">
            {count(load.totals.bilties, 'bilty', 'bilties')} · {load.totals.packages} packages ·{' '}
            {formatKg(load.totals.chargeableWeightGrams)}
            {load.totals.toPayPaise ? ` · To Pay ${formatInr(load.totals.toPayPaise)}` : ''}
          </p>
        </div>
        {load.bilties.length === 0 ? (
          <EmptyState title="No bilties on this load yet" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Bilty no.</Th>
                <Th>To</Th>
                <Th>Consignor → Consignee</Th>
                <Th className="text-right">Pkgs / weight</Th>
                <Th>Payment</Th>
                <Th>E-way bill</Th>
                <Th>Status</Th>
                {open && canEdit ? <Th /> : null}
              </tr>
            </thead>
            <tbody>
              {load.bilties.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/admin/bilties/${b.id}`}
                      className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                    >
                      {b.number}
                    </Link>
                    {b.dispatchNumber ? (
                      <span className="block text-xs text-slate-500">via hub</span>
                    ) : null}
                  </Td>
                  <Td className="font-mono text-xs">{b.destinationCode ?? b.destination}</Td>
                  <Td>
                    {b.consignorName}
                    <span className="block text-xs text-slate-500">→ {b.consigneeName}</span>
                  </Td>
                  <Td className="text-right tabular-nums">
                    {b.packages}
                    <span className="block text-xs text-slate-500">
                      {formatKg(b.chargeableWeightGrams)}
                    </span>
                  </Td>
                  <Td>
                    {PAYMENT_TYPE_LABELS[b.paymentType]}
                    {b.paymentType === 'TO_PAY' ? (
                      <span className="block text-xs text-slate-500">
                        {formatInr(b.balancePaise)}
                      </span>
                    ) : null}
                  </Td>
                  <Td>
                    {b.ewayBillNumber ? (
                      <>
                        <span className="font-mono text-xs">{b.ewayBillNumber}</span>
                        <span
                          className={`block text-xs ${b.ewayUpdatedAt ? 'text-green-700' : 'text-amber-700'}`}
                        >
                          {b.ewayUpdatedAt ? 'Updated' : 'Needs update'}
                        </span>
                      </>
                    ) : (
                      '–'
                    )}
                  </Td>
                  <Td>
                    <StatusBadge status={b.status} />
                  </Td>
                  {open && canEdit ? (
                    <Td>
                      <RemoveBiltyButton loadId={id} biltyId={b.id} number={b.number} />
                    </Td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      {open && canEdit ? (
        <section>
          <h2 className="mb-1 font-semibold text-slate-900">Add bilties</h2>
          <p className="mb-3 text-sm text-slate-500">
            Rail bilties booked from {load.originStation.code} that are not on a load yet
            {load.destinationStation
              ? `; those to ${load.destinationStation.code} are listed first`
              : ''}
            .
          </p>
          {eligible.length ? (
            <AddBiltiesForm key={eligible.map((b) => b.id).join()} loadId={id} bilties={eligible} />
          ) : (
            <EmptyState title="No bilties waiting at this station" />
          )}
        </section>
      ) : null}

      {open && canCancel ? (
        <section className="max-w-md">
          <h2 className="mb-2 font-semibold text-slate-900">Cancel this load</h2>
          <p className="mb-3 text-sm text-slate-500">Its bilties go back to waiting for a load.</p>
          <StepForm
            loadId={id}
            step="cancel"
            label="Cancel load"
            variant="danger"
            withNote={false}
            confirm="Cancel this load?"
            hint="Only before loading. The load number is kept as cancelled and its bilties go back to waiting for a load."
          />
        </section>
      ) : null}
    </div>
  );
}
