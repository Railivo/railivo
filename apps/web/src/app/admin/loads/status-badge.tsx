import { LOAD_STATUS_LABELS, type LoadStatus } from '@railivo/shared';
import { Badge } from '@/components/ui';

export function LoadStatusBadge({ status }: { status: LoadStatus }) {
  const tone =
    status === 'CANCELLED'
      ? 'red'
      : status === 'ARRIVED'
        ? 'green'
        : status === 'OPEN'
          ? 'amber'
          : 'blue';
  return <Badge tone={tone}>{LOAD_STATUS_LABELS[status]}</Badge>;
}
