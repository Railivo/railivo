import {
  type AgentDto,
  AT_DESTINATION_STATUSES,
  type AuthUser,
  type BiltyDto,
  COLLECTED_BY_LABELS,
  type CollectionDto,
  can,
  formatInr,
  PAYMENT_MODE_LABELS,
} from '@railivo/shared';
import {
  addCollectionAction,
  cancelCollectionAction,
  deliverAction,
  deliveryStepAction,
  resendCodeAction,
} from '@/app/admin/deliveries/actions';
import {
  CancelPaymentButton,
  DeliverForm,
  DeliveryStepButtons,
  PaymentForm,
} from '@/components/delivery-forms';
import { Card } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDateTime, formatDay } from '@/lib/dates';
import { checklistsByStatus, DELIVERY_STEP_STATUSES } from '@/lib/workflow';

/** Payments received and, at the destination, delivery (docs/PLAN.md 5.6). */
export async function DeliveryAndPayments({ bilty, user }: { bilty: BiltyDto; user: AuthUser }) {
  if (bilty.status === 'CANCELLED') return null;
  const canEdit = can(user.permissions, 'deliveries', 'EDIT');
  const canFull = can(user.permissions, 'deliveries', 'FULL');
  const atDestination = AT_DESTINATION_STATUSES.includes(bilty.status);
  const [collections, agents, checklists] = await Promise.all([
    adminFetch<CollectionDto[]>(`/bilties/${bilty.id}/collections`),
    canEdit
      ? adminFetch<AgentDto[]>('/agents').catch(() => [] as AgentDto[])
      : Promise.resolve([] as AgentDto[]),
    canEdit && atDestination ? checklistsByStatus(DELIVERY_STEP_STATUSES) : undefined,
  ]);
  const destinationAgents = agents
    .filter((a) => a.isActive && a.stations.some((s) => s.id === bilty.destinationStation?.id))
    .map((a) => ({ id: a.id, name: a.name }));
  const d = bilty.delivery;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Delivery and payments
        </p>
        <p className="text-sm">
          Collected {formatInr(bilty.collectedPaise)} of{' '}
          {formatInr(bilty.totals.balancePaise + bilty.notesPaise)}
          {bilty.outstandingPaise > 0 ? (
            <span className="ml-2 font-semibold text-amber-800">
              Due {formatInr(bilty.outstandingPaise)}
            </span>
          ) : (
            <span className="ml-2 font-semibold text-green-700">Nothing due</span>
          )}
        </p>
      </div>

      {d.deliveredAt ? (
        <p className="mt-3 rounded-xl bg-green-50 px-3 py-2 text-sm text-green-900">
          Delivered {formatDateTime(d.deliveredAt)}
          {d.receiverName ? ` to ${d.receiverName}` : ''}
          {d.receiverMobile ? ` (${d.receiverMobile})` : ''}.
          {d.deliveryNote ? ` ${d.deliveryNote}` : ''}
          {d.deliveredWithBalanceDue ? (
            <span className="block font-semibold text-amber-800">
              Delivered with To Pay still due.
            </span>
          ) : null}
        </p>
      ) : null}

      {collections.length ? (
        <table className="mt-3 w-full text-left text-sm">
          <thead className="text-xs uppercase text-slate-500">
            <tr>
              <th className="py-1">Date</th>
              <th className="py-1">Received by</th>
              <th className="py-1">Mode</th>
              <th className="py-1 text-right">Amount</th>
              <th className="py-1" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {collections.map((c) => (
              <tr key={c.id} className={c.cancelledAt ? 'text-slate-400 line-through' : undefined}>
                <td className="py-1.5">{formatDay(c.receivedOn)}</td>
                <td className="py-1.5">
                  {c.collectedBy === 'AGENT'
                    ? `Agent ${c.agent?.name ?? ''}`
                    : COLLECTED_BY_LABELS.OFFICE}
                  {c.collectedBy === 'AGENT' ? (
                    <span className="block text-xs text-slate-500">
                      {c.serviceChargePaise
                        ? `Service charge ${formatInr(c.serviceChargePaise)} · owes ${formatInr(c.agentDuePaise)} · `
                        : ''}
                      {c.remittedPaise >= c.agentDuePaise
                        ? 'sent to office'
                        : c.remittedPaise > 0
                          ? `${formatInr(c.remittedPaise)} sent, ${formatInr(c.agentDuePaise - c.remittedPaise)} to come`
                          : 'not sent yet'}
                    </span>
                  ) : null}
                  {c.tdsPaise ? (
                    <span className="block text-xs text-slate-500">
                      + TDS deducted {formatInr(c.tdsPaise)}
                    </span>
                  ) : null}
                </td>
                <td className="py-1.5">
                  {PAYMENT_MODE_LABELS[c.mode]}
                  {c.reference ? (
                    <span className="block text-xs text-slate-500">{c.reference}</span>
                  ) : null}
                </td>
                <td className="py-1.5 text-right tabular-nums">{formatInr(c.amountPaise)}</td>
                <td className="py-1.5 text-right">
                  {c.receiptNumber ? (
                    <a
                      href={`/print/receipt/${c.id}`}
                      target="_blank"
                      rel="noreferrer"
                      title={`Print money receipt ${c.receiptNumber}`}
                      className="mr-3 text-xs font-medium text-brand-700 no-underline hover:underline"
                    >
                      Receipt
                    </a>
                  ) : null}
                  {c.cancelledAt ? (
                    <span className="text-xs no-underline">Cancelled: {c.cancelReason}</span>
                  ) : canFull && c.remittedPaise === 0 ? (
                    <CancelPaymentButton
                      action={cancelCollectionAction.bind(null, bilty.id, c.id)}
                    />
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="mt-2 text-sm text-slate-500">No payments recorded yet.</p>
      )}

      {canEdit && bilty.outstandingPaise > 0 && !atDestination ? (
        <div className="mt-3">
          <PaymentForm
            action={addCollectionAction.bind(null, bilty.id)}
            outstandingPaise={bilty.outstandingPaise}
            agents={destinationAgents}
          />
        </div>
      ) : null}

      {canEdit && atDestination ? (
        <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
          <DeliveryStepButtons
            action={deliveryStepAction.bind(null, bilty.id)}
            status={bilty.status}
            deliveryType={bilty.deliveryType}
            checklists={checklists}
          />
          <DeliverForm
            action={deliverAction.bind(null, bilty.id)}
            who="office"
            paymentType={bilty.paymentType}
            outstandingPaise={bilty.outstandingPaise}
            podRequired={d.podRequired}
            canOverride={canFull}
            agents={destinationAgents}
            podPhotos={d.podPhotos}
            photos={{ biltyId: bilty.id }}
            checklists={checklists?.DELIVERED}
            otp={
              d.otpRequired
                ? {
                    sentAt: d.otpSentAt,
                    canSkip: canFull,
                    resend: resendCodeAction.bind(null, bilty.id),
                  }
                : undefined
            }
          />
        </div>
      ) : null}
    </Card>
  );
}
