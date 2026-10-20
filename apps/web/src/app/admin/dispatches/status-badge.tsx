import { DISPATCH_STATUS_LABELS, type DispatchStatus } from '@railivo/shared';
import { Badge } from '@/components/ui';

export function DispatchStatusBadge({ status }: { status: DispatchStatus }) {
  const tone =
    status === 'CANCELLED'
      ? 'red'
      : status === 'CLOSED'
        ? 'green'
        : status === 'SENT'
          ? 'amber'
          : 'blue';
  return <Badge tone={tone}>{DISPATCH_STATUS_LABELS[status]}</Badge>;
}
