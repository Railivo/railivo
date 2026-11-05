import {
  MESSAGE_STATUS_LABELS,
  NOTIFICATION_CHANNEL_LABELS,
  NOTIFICATION_EVENT_LABELS,
  type NotificationMessageDto,
} from '@railivo/shared';
import { Card } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { formatDateTime } from '@/lib/dates';

const TONE: Record<NotificationMessageDto['status'], string> = {
  QUEUED: 'bg-slate-100 text-slate-700',
  SENDING: 'bg-slate-100 text-slate-700',
  SENT: 'bg-green-50 text-green-800',
  FAILED: 'bg-red-50 text-red-800',
  NOT_SENT: 'bg-amber-50 text-amber-900',
};

/** Messages to the consignor and consignee about this bilty (docs/PLAN.md 5.9). */
export async function BiltyMessages({ biltyId }: { biltyId: string }) {
  const messages = await adminFetch<NotificationMessageDto[]>(`/bilties/${biltyId}/messages`).catch(
    () => [] as NotificationMessageDto[],
  );
  if (!messages.length) return null;
  return (
    <Card className="p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Messages to customers
      </p>
      <ul className="mt-2 divide-y divide-slate-100">
        {messages.map((m) => (
          <li key={m.id} className="py-2 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-medium text-slate-900">
                {NOTIFICATION_EVENT_LABELS[m.event]} ·{' '}
                {m.recipient === 'CONSIGNOR' ? 'Consignor' : 'Consignee'} {m.mobile}
              </span>
              <span className="flex items-center gap-2 text-xs text-slate-500">
                {formatDateTime(m.sentAt ?? m.createdAt)}
                <span className={`rounded-full px-2 py-0.5 font-semibold ${TONE[m.status]}`}>
                  {MESSAGE_STATUS_LABELS[m.status]}
                  {m.channel ? ` by ${NOTIFICATION_CHANNEL_LABELS[m.channel]}` : ''}
                </span>
              </span>
            </div>
            <p className="mt-0.5 text-slate-600">{m.body}</p>
            {m.error && m.status !== 'SENT' ? (
              <p className="mt-0.5 text-xs text-slate-500">
                {m.error}
                {m.status === 'QUEUED' ? ` · will try again (attempt ${m.attempts + 1})` : ''}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
