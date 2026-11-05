import {
  DELIVERY_TYPE_LABELS,
  type DeliveryListItem,
  formatInr,
  PAYMENT_TYPE_LABELS,
  type ShipmentStatus,
  type WorkflowChecklistDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { StatusBadge } from '@/app/admin/bilties/status-badge';
import { DeliverForm, DeliveryStepButtons } from '@/components/delivery-forms';
import { Card, EmptyState } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDateTime } from '@/lib/dates';
import { checklistsByStatus, DELIVERY_STEP_STATUSES } from '@/lib/workflow';
import { uploadAgentPhotoAction } from '../photo-actions';
import { agentDeliverAction, agentResendCodeAction, agentStepAction } from './actions';

export const metadata: Metadata = { title: 'Deliveries' };

const VIEWS = [
  { key: 'waiting', label: 'To get ready' },
  { key: 'ready', label: 'Ready / out' },
  { key: 'delivered', label: 'Delivered' },
] as const;

function DeliveryCard({
  d,
  done,
  checklists,
}: {
  d: DeliveryListItem;
  done: boolean;
  checklists: Partial<Record<ShipmentStatus, WorkflowChecklistDto[]>>;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-mono text-sm font-semibold text-slate-900">{d.number}</p>
          <p className="text-sm text-slate-600">
            {d.originCode} → {d.destinationCode} · {d.packages} pkg ·{' '}
            {DELIVERY_TYPE_LABELS[d.deliveryType]}
          </p>
        </div>
        <StatusBadge status={d.status} />
      </div>
      <p className="mt-2 text-sm">
        {d.consigneeName}
        {d.consigneeMobile ? (
          <a href={`tel:${d.consigneeMobile}`} className="ml-2 text-brand-700">
            {d.consigneeMobile}
          </a>
        ) : null}
      </p>
      {d.podRequired && !done ? (
        <p className="mt-1 text-xs font-semibold text-amber-800">
          {d.podPhotos > 0 ? '✓ POD photo taken' : 'POD photo needed before delivery'}
        </p>
      ) : null}
      <p className="mt-1 text-sm font-semibold">
        {d.outstandingPaise > 0
          ? `Collect ${formatInr(d.outstandingPaise)} (${PAYMENT_TYPE_LABELS[d.paymentType]})`
          : 'Nothing to collect'}
      </p>
      {done ? (
        <p className="mt-1 text-xs text-slate-500">Delivered {formatDateTime(d.deliveredAt)}</p>
      ) : (
        <div className="mt-3 space-y-3">
          <DeliveryStepButtons
            action={agentStepAction.bind(null, d.id)}
            status={d.status}
            deliveryType={d.deliveryType}
            checklists={checklists}
          />
          <details className="rounded-xl border border-slate-200 p-3">
            <summary className="cursor-pointer text-sm font-semibold text-brand-700">
              Deliver
            </summary>
            <div className="mt-3">
              <DeliverForm
                action={agentDeliverAction.bind(null, d.id)}
                who="agent"
                paymentType={d.paymentType}
                outstandingPaise={d.outstandingPaise}
                podRequired={d.podRequired}
                podPhotos={d.podPhotos}
                photos={{ biltyId: d.id, upload: uploadAgentPhotoAction }}
                checklists={checklists.DELIVERED}
                otp={
                  d.otpRequired
                    ? {
                        sentAt: d.otpSentAt,
                        canSkip: false,
                        resend: agentResendCodeAction.bind(null, d.id),
                      }
                    : undefined
                }
              />
            </div>
          </details>
        </div>
      )}
    </Card>
  );
}

export default async function AgentDeliveriesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view: v } = await searchParams;
  const view = VIEWS.find((x) => x.key === v) ?? VIEWS[0];
  const [rows, checklists] = await Promise.all([
    adminFetch<DeliveryListItem[]>(`/agent/deliveries?view=${view.key}`),
    view.key === 'delivered' ? {} : checklistsByStatus(DELIVERY_STEP_STATUSES, 'AGENT'),
  ]);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-slate-900">Deliveries</h1>
      <div className="flex gap-2">
        {VIEWS.map((x) => (
          <Link
            key={x.key}
            href={`/agent/deliveries?view=${x.key}`}
            aria-current={x.key === view.key ? 'page' : undefined}
            className={`flex-1 rounded-full px-3 py-2 text-center text-sm font-semibold transition ${
              x.key === view.key
                ? 'bg-ink text-white shadow-float'
                : 'bg-white text-slate-700 shadow-soft'
            }`}
          >
            {x.label}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <EmptyState title="Nothing here right now" />
      ) : (
        <div className="space-y-3">
          {rows.map((d) => (
            <DeliveryCard
              key={d.id}
              d={d}
              done={view.key === 'delivered'}
              checklists={checklists}
            />
          ))}
        </div>
      )}
    </div>
  );
}
