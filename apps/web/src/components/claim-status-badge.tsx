import { CLAIM_STATUS_LABELS, type ClaimStatus } from '@railivo/shared';
import { Badge } from '@/components/ui';

const TONE: Record<ClaimStatus, 'amber' | 'blue' | 'green' | 'slate'> = {
  OPEN: 'amber',
  INVESTIGATING: 'blue',
  SETTLED: 'green',
  REJECTED: 'slate',
};

export function ClaimStatusBadge({ status }: { status: ClaimStatus }) {
  return <Badge tone={TONE[status]}>{CLAIM_STATUS_LABELS[status]}</Badge>;
}
