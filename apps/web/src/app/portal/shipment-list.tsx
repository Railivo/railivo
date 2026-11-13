import {
  formatInr,
  PAYMENT_TYPE_LABELS,
  PORTAL_STAGE_LABELS,
  type PortalBiltyRow,
} from '@railivo/shared';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui';
import { formatKg } from '@/lib/amounts';
import { formatDay } from '@/lib/dates';

const TONE = {
  BOOKED: 'slate',
  IN_TRANSIT: 'blue',
  AT_DESTINATION: 'amber',
  DELIVERED: 'green',
  ATTENTION: 'red',
} as const;

/** The customer's bilties as cards: works the same on a phone and a desktop. */
export function ShipmentList({ rows }: { rows: PortalBiltyRow[] }) {
  return (
    <ul className="space-y-2">
      {rows.map((b) => (
        <li key={b.id}>
          <Link
            href={`/portal/shipments/${b.id}`}
            className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-soft transition hover:shadow-float"
          >
            <span
              className={`grid size-9 shrink-0 place-items-center rounded-full ${
                b.direction === 'SENT' ? 'bg-brand-50 text-brand-700' : 'bg-green-50 text-green-700'
              }`}
              title={b.direction === 'SENT' ? 'Sent by you' : 'Sent to you'}
            >
              {b.direction === 'SENT' ? (
                <ArrowUpRight className="size-4" />
              ) : (
                <ArrowDownLeft className="size-4" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-mono text-sm font-semibold text-ink">{b.number}</span>
              <span className="block truncate text-sm text-slate-600">
                {b.route} · {b.direction === 'SENT' ? 'to' : 'from'} {b.otherParty}
              </span>
              <span className="block text-xs text-slate-500">
                {formatDay(b.biltyDate)} · {b.packages} pkgs · {formatKg(b.chargeableWeightGrams)} ·{' '}
                {PAYMENT_TYPE_LABELS[b.paymentType]}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <Badge tone={TONE[b.stage]}>{PORTAL_STAGE_LABELS[b.stage]}</Badge>
              {b.duePaise ? (
                <span className="text-xs font-semibold text-red-700">
                  Due {formatInr(b.duePaise)}
                </span>
              ) : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
