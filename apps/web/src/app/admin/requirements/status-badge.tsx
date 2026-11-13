import { REQUIREMENT_STATUS_LABELS, type RequirementStatus } from '@railivo/shared';
import { Badge } from '@/components/ui';

const TONE: Record<RequirementStatus, 'amber' | 'blue' | 'green' | 'slate'> = {
  NEW: 'amber',
  ASSIGNED: 'blue',
  BOOKED: 'green',
  DECLINED: 'slate',
};

export function RequirementStatusBadge({ status }: { status: RequirementStatus }) {
  return <Badge tone={TONE[status]}>{REQUIREMENT_STATUS_LABELS[status]}</Badge>;
}
