import { z } from 'zod';

/**
 * Approvals (docs/decisions/0031-approvals.md): something waits for a manager's yes or no before
 * it goes ahead. The first kind is a bilty priced below the company's floor.
 */

export const APPROVAL_KINDS = ['BELOW_FLOOR'] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];
export const APPROVAL_KIND_LABELS: Record<ApprovalKind, string> = {
  BELOW_FLOOR: 'Freight below the floor',
};

export const APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];
export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = {
  PENDING: 'Waiting',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  WITHDRAWN: 'No longer needed',
};

/** A no needs a reason, so the person who asked knows what to change. */
export const approvalDecisionSchema = z
  .object({
    approve: z.boolean(),
    note: z.preprocess(
      (v) => (typeof v === 'string' && !v.trim() ? undefined : v),
      z.string().trim().max(300).optional(),
    ),
  })
  .superRefine((d, ctx) => {
    if (!d.approve && !d.note) {
      ctx.addIssue({ code: 'custom', path: ['note'], message: 'Say why it is rejected' });
    }
  });
export type ApprovalDecision = z.infer<typeof approvalDecisionSchema>;

/** What a below-floor request carries. */
export interface BelowFloorDetails {
  freightPaise: number;
  /** What the rate master would charge for the same weight. */
  masterFreightPaise: number;
  /** How far below the master, in whole percent. */
  discountPercent: number;
  /** The company's floor when it was asked. */
  floorPercent: number;
}

export interface ApprovalDto {
  id: string;
  kind: ApprovalKind;
  entity: { type: 'BILTY'; id: string; label: string; href: string };
  details: BelowFloorDetails;
  status: ApprovalStatus;
  requestedByName: string | null;
  createdAt: string;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  /** The person looking may decide it: right access, and not the one who asked. */
  canDecide: boolean;
}

/**
 * Whether a fixed freight is below the floor: more than `floorPercent` under the rate master's
 * freight for the same weight. Null when it isn't, or there is no floor or master price.
 */
export function belowFloor(
  freightPaise: number,
  masterFreightPaise: number | null,
  floorPercent: number | null,
): BelowFloorDetails | null {
  if (!floorPercent || !masterFreightPaise || masterFreightPaise <= 0) return null;
  const lowest = Math.ceil((masterFreightPaise * (100 - floorPercent)) / 100);
  if (freightPaise >= lowest) return null;
  return {
    freightPaise,
    masterFreightPaise,
    discountPercent: Math.round(((masterFreightPaise - freightPaise) / masterFreightPaise) * 100),
    floorPercent,
  };
}
