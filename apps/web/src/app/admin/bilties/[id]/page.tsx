import type { BiltyWalletDto } from '@railivo/shared';
import {
  BILTY_EDITABLE_STATUSES,
  type BiltyDto,
  type BiltyEventDto,
  can,
  canTransition,
  DELIVERY_TYPE_LABELS,
  type ExceptionAction,
  formatGstRate,
  formatInr,
  type NoteListItem,
  PAYMENT_TYPE_LABELS,
  type PhotoDto,
  SHIPMENT_STATUS_LABELS,
  type ShareLinkDto,
  stateByCode,
  TRANSPORT_MODE_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CustomFieldValues } from '@/components/custom-field-values';
import { JourneyLine } from '@/components/journey-line';
import { PhotoGrid, PhotoUploader } from '@/components/photos';
import { SharePanel } from '@/components/share-panel';
import { Card, LinkButton, PageHeader } from '@/components/ui';
import { WalletPay } from '@/components/wallet-pay';
import { adminFetch } from '@/lib/admin';
import { formatKg } from '@/lib/amounts';
import { ApiError } from '@/lib/api';
import { customFieldsFor } from '@/lib/custom-fields';
import { formatDateTime } from '@/lib/dates';
import { requireAdminUser } from '@/lib/session';
import { StatusBadge } from '../status-badge';
import { BiltyApprovals } from './approvals-panel';
import { CancelBiltyForm } from './cancel-form';
import { ClaimsCard } from './claims-card';
import { ExceptionActions } from './exception-actions';
import { BiltyMessages } from './messages';
import { DeliveryAndPayments } from './payments';
import { SubSteps } from './sub-steps';
import { payFromWalletAction, undoWalletPaymentAction } from './wallet-actions';

export const metadata: Metadata = { title: 'Bilty' };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right text-slate-900">{children}</dd>
    </div>
  );
}

function PartyCard({ title, party }: { title: string; party: BiltyDto['consignor'] }) {
  return (
    <Card className="p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <p className="mt-2 font-medium text-slate-900">{party.name}</p>
      {party.address ? (
        <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{party.address}</p>
      ) : null}
      <p className="mt-2 text-sm text-slate-600">
        {party.mobile ? <span className="block">Mobile: {party.mobile}</span> : null}
        {party.gstin ? <span className="block font-mono text-xs">GSTIN: {party.gstin}</span> : null}
      </p>
    </Card>
  );
}

export default async function BiltyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const [{ id }, { created }, { user }] = await Promise.all([
    params,
    searchParams,
    requireAdminUser(),
  ]);
  const [bilty, events, fields] = await Promise.all([
    adminFetch<BiltyDto>(`/bilties/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<BiltyEventDto[]>(`/bilties/${id}/events`).catch(() => [] as BiltyEventDto[]),
    customFieldsFor('BILTY'),
  ]);
  const [links, notes, photos] = await Promise.all([
    adminFetch<ShareLinkDto[]>(`/share-links?kind=BILTY&id=${id}`).catch(
      () => [] as ShareLinkDto[],
    ),
    can(user.permissions, 'deliveries', 'VIEW')
      ? adminFetch<NoteListItem[]>(`/notes?biltyId=${id}`).catch(() => [] as NoteListItem[])
      : Promise.resolve([] as NoteListItem[]),
    adminFetch<PhotoDto[]>(`/photos?biltyId=${id}`).catch(() => [] as PhotoDto[]),
  ]);
  const t = bilty.totals;
  // A bilty's numbers are fixed while credit or debit notes stand against them.
  const hasNotes = notes.some((n) => !n.cancelled);
  const canEdit =
    can(user.permissions, 'bilties', 'EDIT') &&
    BILTY_EDITABLE_STATUSES.includes(bilty.status) &&
    !hasNotes;
  const canCancel =
    can(user.permissions, 'bilties', 'FULL') &&
    canTransition(bilty.status, 'CANCELLED') &&
    !hasNotes;
  const canNote = can(user.permissions, 'deliveries', 'EDIT') && bilty.status !== 'CANCELLED';
  const half = formatGstRate(bilty.gstRateBps / 2);

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={bilty.number}
        description={
          <>
            {TRANSPORT_MODE_LABELS[bilty.mode]} · {bilty.originCity} → {bilty.destinationCity} ·{' '}
            {new Date(`${bilty.biltyDate}T00:00:00`).toLocaleDateString('en-IN', {
              dateStyle: 'medium',
            })}
          </>
        }
        back={{ href: '/admin/bilties', label: 'Bilties' }}
        actions={
          <>
            <StatusBadge status={bilty.status} />
            {bilty.status !== 'CANCELLED' ? (
              <LinkButton
                href={`/print/bilty/${id}`}
                target="_blank"
                hint="Opens the bilty copies (Shipper, Consignor, Consignee, Accounts) in a new tab. Print them, or choose Save as PDF to send on WhatsApp."
              >
                Print / PDF
              </LinkButton>
            ) : null}
            {bilty.status !== 'CANCELLED' ? (
              <SharePanel
                kind="BILTY"
                id={id}
                title={`Bilty ${bilty.number}`}
                message={`${bilty.number} · ${bilty.originCity} → ${bilty.destinationCity} · ${bilty.packages} pkgs
View, print or save the bilty:`}
                recipients={[
                  {
                    label: 'consignor',
                    name: bilty.consignor.name,
                    mobile: bilty.consignor.mobile,
                  },
                  {
                    label: 'consignee',
                    name: bilty.consignee.name,
                    mobile: bilty.consignee.mobile,
                  },
                ]}
                links={links}
                revalidate={`/admin/bilties/${id}`}
              />
            ) : null}
            {canEdit && bilty.status !== 'CANCELLED' ? (
              <LinkButton
                href={`/admin/bilties/${id}/edit`}
                variant="secondary"
                hint="Correct details on this bilty. The number stays the same and every change is recorded in its history."
              >
                Edit
              </LinkButton>
            ) : null}
            {[
              'RECEIVED_AT_DESTINATION',
              'READY_FOR_COLLECTION',
              'OUT_FOR_DELIVERY',
              'DELIVERED',
            ].includes(bilty.status) ? (
              <LinkButton
                href={`/print/delivery-slip/${id}`}
                target="_blank"
                variant="secondary"
                hint="A slip to hand over with the goods: bilty, packages, To Pay received, and lines for the receiver's name, mobile and signature."
              >
                Delivery slip
              </LinkButton>
            ) : null}
            {bilty.status !== 'CANCELLED' ? (
              <LinkButton
                href={`/print/stickers/bilty/${id}`}
                target="_blank"
                variant="secondary"
                hint={`Prints ${bilty.packages} marking sticker${bilty.packages === 1 ? '' : 's'}, one per package (“3 of ${bilty.packages}”), sized to fit A4 sticker paper or a label printer. No amounts are printed.`}
              >
                Stickers
              </LinkButton>
            ) : null}
            {can(user.permissions, 'bilties', 'EDIT') ? (
              <LinkButton
                href={`/admin/bilties/new?from=${id}`}
                variant="secondary"
                hint="Starts a new bilty with the same parties, route, goods, rate and charges. You then check the date, invoice and e-way bill and save it as a new number."
              >
                New bilty like this
              </LinkButton>
            ) : null}
          </>
        }
      />

      <JourneyLine
        status={bilty.status}
        deliveryType={bilty.deliveryType}
        events={events}
        from={bilty.originCity}
        to={bilty.destinationCity}
      />

      {bilty.status === 'ON_HOLD' ? <BiltyApprovals biltyId={bilty.id} /> : null}

      {created ? (
        <p role="status" className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800">
          Bilty {bilty.number} created.
        </p>
      ) : null}
      {bilty.status === 'CANCELLED' ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          Cancelled on {new Date(bilty.cancelledAt as string).toLocaleString('en-IN')}:{' '}
          {bilty.cancelReason}
        </p>
      ) : null}
      {bilty.hub && !bilty.load ? (
        <p className="rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-800">
          {bilty.hub.receivedAt
            ? `At ${bilty.hub.hubName} hub since ${new Date(bilty.hub.receivedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}, waiting for a train.`
            : `Sent to ${bilty.hub.hubName} hub on ${new Date(`${bilty.hub.sentOn}T00:00:00`).toLocaleDateString('en-IN', { dateStyle: 'medium' })}, not yet confirmed there.`}{' '}
          <Link
            href={`/admin/dispatches/${bilty.hub.dispatchId}`}
            className="font-medium underline"
          >
            {bilty.hub.dispatchNumber}
          </Link>
        </p>
      ) : null}
      {bilty.warnings.map((w) => (
        <p key={w} className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {w}
        </p>
      ))}

      <div className="grid gap-4 md:grid-cols-2">
        <PartyCard title="Consignor" party={bilty.consignor} />
        <PartyCard title="Consignee" party={bilty.consignee} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Shipment</p>
          <dl className="mt-2 divide-y divide-slate-100">
            <Row label="Branch">
              {bilty.branch.code} · {bilty.branch.name}
            </Row>
            <Row label="Route">
              {bilty.originStation
                ? `${bilty.originStation.code} → ${bilty.destinationStation?.code}`
                : `${bilty.originCity} → ${bilty.destinationCity}`}
            </Row>
            <Row label="Train / vehicle">{bilty.vehicleNumber ?? '–'}</Row>
            {bilty.mode === 'RAIL' ? (
              <Row label="Load">
                {bilty.load ? (
                  <Link
                    href={`/admin/loads/${bilty.load.id}`}
                    className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                  >
                    {bilty.load.number}
                  </Link>
                ) : (
                  'Not on a load yet'
                )}
              </Row>
            ) : null}
            <Row label="Goods">
              {bilty.packages} × {bilty.packing ?? 'packages'}
              {bilty.contents ? `, ${bilty.contents}` : ''}
            </Row>
            {bilty.hideAmounts ? <Row label="Print">Without amounts (“As agreed”)</Row> : null}
            {bilty.quotation ? (
              <Row label="Rate">
                Agreed in quotation{' '}
                <Link
                  href={`/admin/quotations/${bilty.quotation.id}`}
                  className="font-medium text-brand-700 hover:underline"
                >
                  {bilty.quotation.number}
                </Link>
              </Row>
            ) : null}
            <Row label="Weight">
              {formatKg(bilty.actualWeightGrams)} actual · {formatKg(bilty.chargeableWeightGrams)}{' '}
              chargeable
            </Row>
            <Row label="Delivery">{DELIVERY_TYPE_LABELS[bilty.deliveryType]}</Row>
            <Row label="Risk">
              {bilty.riskType === 'OWNER'
                ? "Owner's risk"
                : `Insured: ${bilty.insuranceCompany} ${bilty.insurancePolicyNumber ?? ''}`}
            </Row>
            <Row label="Invoice">
              {bilty.invoiceNumber ?? '–'}
              {bilty.declaredValuePaise != null ? ` · ${formatInr(bilty.declaredValuePaise)}` : ''}
            </Row>
            <Row label="E-way bill">
              {bilty.ewayBillNumber ?? '–'}
              {bilty.ewayBillNumber && bilty.ewayUpdatedAt ? (
                <span className="block text-xs text-green-700">
                  Transport details updated {formatDateTime(bilty.ewayUpdatedAt)}
                </span>
              ) : null}
            </Row>
            {bilty.remarks ? <Row label="Remarks">{bilty.remarks}</Row> : null}
            <Row label="Created">
              {new Date(bilty.createdAt).toLocaleString('en-IN')}
              {bilty.createdBy ? ` by ${bilty.createdBy}` : ''}
            </Row>
          </dl>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Charges · {PAYMENT_TYPE_LABELS[bilty.paymentType]} (billed to{' '}
            {bilty.billTo === 'CONSIGNOR' ? 'consignor' : 'consignee'})
          </p>
          <dl className="mt-2 divide-y divide-slate-100">
            <Row label="Freight">
              {formatInr(t.freightPaise)}
              <span className="block text-xs text-slate-500">
                {bilty.rateBasis === 'FIXED'
                  ? 'Fixed amount'
                  : `${Math.ceil(bilty.chargeableWeightGrams / 1000)} kg × ${formatInr(bilty.ratePerKgPaise ?? 0)}`}
              </span>
            </Row>
            {bilty.charges.map((c) => (
              <Row key={c.id} label={c.note ? `${c.name} (${c.note})` : c.name}>
                {formatInr(c.amountPaise)}
              </Row>
            ))}
            <Row label="Subtotal">{formatInr(t.subtotalPaise)}</Row>
            {t.taxType === 'IGST' ? (
              <Row label={`IGST ${formatGstRate(bilty.gstRateBps)}`}>{formatInr(t.igstPaise)}</Row>
            ) : t.taxType === 'NONE' ? null : (
              <>
                <Row label={`CGST ${half}`}>{formatInr(t.cgstPaise)}</Row>
                <Row label={`${t.taxType === 'CGST_UTGST' ? 'UTGST' : 'SGST'} ${half}`}>
                  {formatInr(t.taxType === 'CGST_UTGST' ? t.utgstPaise : t.sgstPaise)}
                </Row>
              </>
            )}
            {t.roundOffPaise ? (
              <Row label="Round off">
                {t.roundOffPaise > 0 ? '+ ' : '− '}
                {formatInr(Math.abs(t.roundOffPaise))}
              </Row>
            ) : null}
            <Row label="Grand total">
              <strong>{formatInr(t.grandTotalPaise)}</strong>
            </Row>
            <Row label="Advance">{formatInr(t.advancePaise)}</Row>
            <Row label="Balance">
              <strong>{formatInr(t.balancePaise)}</strong>
            </Row>
            {bilty.notesPaise ? (
              <>
                <Row label="Credit and debit notes">
                  {bilty.notesPaise < 0 ? '− ' : '+ '}
                  {formatInr(Math.abs(bilty.notesPaise))}
                </Row>
                <Row label="To be paid after notes">
                  <strong>{formatInr(t.balancePaise + bilty.notesPaise)}</strong>
                </Row>
              </>
            ) : null}
          </dl>
          <p className="mt-2 text-xs text-slate-500">
            Place of supply: {stateByCode(t.placeOfSupply)?.name ?? t.placeOfSupply}. Issued under
            GSTIN {bilty.branch.gstin ?? 'not set'}.
          </p>
        </Card>
      </div>

      {bilty.goods.length ? (
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Goods</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Description</th>
                  <th className="py-2 pr-3">Packing</th>
                  <th className="py-2 pr-3 text-right">Pkgs</th>
                  <th className="py-2 pr-3 text-right">Weight</th>
                  <th className="py-2">HSN</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bilty.goods.map((g, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: lines have no id and keep their order
                  <tr key={i}>
                    <td className="py-2 pr-3">{g.description}</td>
                    <td className="py-2 pr-3">{g.packing ?? '–'}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{g.packages ?? '–'}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {g.weightGrams != null ? formatKg(g.weightGrams) : '–'}
                    </td>
                    <td className="py-2 font-mono text-xs">{g.hsnCode ?? '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      <CustomFieldValues defs={fields} values={bilty.customFields} />

      <Card className="space-y-3 p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Photos ({photos.length})
        </p>
        {can(user.permissions, 'bilties', 'EDIT') && bilty.status !== 'CANCELLED' ? (
          <PhotoUploader target={{ kind: 'bilty', id }} />
        ) : null}
        <PhotoGrid
          photos={photos}
          userId={user.id}
          canRemoveAny={can(user.permissions, 'bilties', 'FULL')}
        />
      </Card>

      <SubSteps bilty={bilty} events={events} user={user} />

      <BiltyMessages biltyId={bilty.id} />

      <DeliveryAndPayments bilty={bilty} user={user} />

      {can(user.permissions, 'deliveries', 'VIEW') ? (
        <BiltyWallet
          biltyId={bilty.id}
          canPay={can(user.permissions, 'deliveries', 'EDIT')}
          canUndo={can(user.permissions, 'deliveries', 'FULL')}
        />
      ) : null}

      {can(user.permissions, 'bilties', 'EDIT') ? (
        <ExceptionActions
          biltyId={bilty.id}
          canCharge={canNote}
          actions={
            await adminFetch<ExceptionAction[]>(`/bilties/${bilty.id}/exception-actions`).catch(
              () => [] as ExceptionAction[],
            )
          }
        />
      ) : null}

      <ClaimsCard
        biltyId={bilty.id}
        canRaise={can(user.permissions, 'bilties', 'EDIT') && bilty.status !== 'CANCELLED'}
      />

      {notes.length || canNote ? (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Credit and debit notes
            </p>
            {canNote ? (
              <LinkButton
                href={`/admin/notes/new?bilty=${id}`}
                variant="secondary"
                hint="Corrects what the customer owes on this bilty after it was issued (overcharged, discount, extra charges), with GST and its own number. The bilty itself stays as issued."
              >
                Credit / debit note
              </LinkButton>
            ) : null}
          </div>
          {notes.length ? (
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {notes.map((n) => (
                <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <Link
                      href={`/admin/notes/${n.id}`}
                      className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                    >
                      {n.number}
                    </Link>{' '}
                    <span className="text-slate-600">{n.reason}</span>
                  </span>
                  <span
                    className={`tabular-nums ${n.cancelled ? 'text-slate-400 line-through' : 'font-medium'}`}
                  >
                    {n.kind === 'CREDIT' ? '− ' : '+ '}
                    {formatInr(n.totalPaise)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-500">None.</p>
          )}
          {hasNotes && can(user.permissions, 'bilties', 'EDIT') ? (
            <p className="mt-2 text-xs text-slate-500">
              While notes stand against this bilty it can't be edited or cancelled.
            </p>
          ) : null}
        </Card>
      ) : null}

      <Card className="p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">History</p>
        {events.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No status changes recorded yet.</p>
        ) : (
          <ol className="mt-3 space-y-3 border-l-2 border-slate-200 pl-4">
            {events.map((e) => (
              <li key={e.id} className="text-sm">
                <p className="font-medium text-slate-900">
                  {e.label ?? SHIPMENT_STATUS_LABELS[e.toStatus]}
                </p>
                <p className="text-xs text-slate-500">
                  {formatDateTime(e.createdAt)}
                  {e.actorName ? ` · ${e.actorName}` : ''}
                  {e.source === 'AGENT' ? ' (agent)' : ''}
                </p>
                {e.note ? <p className="mt-0.5 text-slate-600">{e.note}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </Card>

      {canCancel ? <CancelBiltyForm id={id} number={bilty.number} /> : null}
    </div>
  );
}

/** The billed customer's wallet, to pay the bilty from it (decision 0068). */
async function BiltyWallet({
  biltyId,
  canPay,
  canUndo,
}: {
  biltyId: string;
  canPay: boolean;
  canUndo: boolean;
}) {
  const w = await adminFetch<BiltyWalletDto | null>(`/bilties/${biltyId}/wallet`).catch(() => null);
  if (!w) return null;
  return (
    <WalletPay
      w={w}
      pay={canPay ? payFromWalletAction.bind(null, biltyId) : undefined}
      undo={canUndo ? undoWalletPaymentAction.bind(null, biltyId) : undefined}
    />
  );
}
