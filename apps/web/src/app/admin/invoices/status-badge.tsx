import { INVOICE_STATUS_LABELS, type InvoiceStatus } from '@railivo/shared';
import { Badge } from '@/components/ui';

export function InvoiceStatusBadge({
  status,
  overdue,
}: {
  status: InvoiceStatus;
  overdue?: boolean;
}) {
  if (overdue) return <Badge tone="red">Overdue</Badge>;
  const tone =
    status === 'PAID'
      ? 'green'
      : status === 'CANCELLED'
        ? 'slate'
        : status === 'PART_PAID'
          ? 'blue'
          : 'amber';
  return <Badge tone={tone}>{INVOICE_STATUS_LABELS[status]}</Badge>;
}
