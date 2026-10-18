import { SHIPMENT_STATUS_LABELS, type ShipmentStatus } from '@railivo/shared';
import { Badge } from '@/components/ui';

export function StatusBadge({ status }: { status: ShipmentStatus }) {
  const tone =
    status === 'CANCELLED' || status === 'LOST' || status === 'DAMAGED'
      ? 'red'
      : status === 'DELIVERED'
        ? 'green'
        : status === 'ON_HOLD'
          ? 'amber'
          : 'blue';
  return <Badge tone={tone}>{SHIPMENT_STATUS_LABELS[status]}</Badge>;
}
