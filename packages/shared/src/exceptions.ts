import { z } from 'zod';
import type { ClaimStatus } from './claims';
import { canTransition, type ShipmentStatus } from './statuses';

/**
 * Exceptions (docs/PLAN.md 5.7, decision 0054): bilties that are stuck and need someone to act.
 * Worked out from each bilty's status and its last status change; nothing extra is stored.
 */
export const EXCEPTION_KINDS = [
  'DELIVERY_FAILED',
  'ON_HOLD',
  'RETURN_TO_ORIGIN',
  'DAMAGED',
  'LOST',
] as const;
export type ExceptionKind = (typeof EXCEPTION_KINDS)[number];

export const EXCEPTION_KIND_LABELS: Record<ExceptionKind, string> = {
  DELIVERY_FAILED: 'Delivery attempt failed',
  ON_HOLD: 'On hold',
  RETURN_TO_ORIGIN: 'Returning to origin',
  DAMAGED: 'Damaged',
  LOST: 'Lost',
};

/** What the office usually does next, shown under each tab. */
export const EXCEPTION_KIND_HINTS: Record<ExceptionKind, string> = {
  DELIVERY_FAILED:
    'Sent out for delivery and brought back to the destination agent. Call the receiver, then send it out again or offer collection.',
  ON_HOLD:
    'Held, for example for a weight or contents mismatch. Settle it with the customer and resume.',
  RETURN_TO_ORIGIN: 'Being sent back to the sender. Follow it until it is returned.',
  DAMAGED: 'Marked damaged. Raise or settle a claim with the customer.',
  LOST: 'Marked lost. Raise or settle a claim with the customer.',
};

/** The bilty status each kind comes from. A failed attempt is back at the destination. */
export const EXCEPTION_STATUS: Record<ExceptionKind, ShipmentStatus> = {
  DELIVERY_FAILED: 'RECEIVED_AT_DESTINATION',
  ON_HOLD: 'ON_HOLD',
  RETURN_TO_ORIGIN: 'RETURN_TO_ORIGIN',
  DAMAGED: 'DAMAGED',
  LOST: 'LOST',
};

export interface ExceptionRowDto {
  id: string;
  number: string;
  kind: ExceptionKind;
  /** When it got into this state: its last status change. */
  since: string;
  /** The note given with that change, e.g. why it was held. */
  note: string | null;
  by: string | null;
  route: string;
  consignorName: string;
  consigneeName: string;
  consigneeMobile: string | null;
  packages: number;
  /** The latest claim on the bilty, if any (decision 0051). */
  claim: { id: string; number: string; status: ClaimStatus } | null;
}

export interface ExceptionsDto {
  counts: Record<ExceptionKind, number>;
  /** Rows of the asked kind, longest waiting first. */
  rows: ExceptionRowDto[];
}

/* ---------- Acting on a bilty ---------- */

/** What the office can do to a stuck or problem bilty; each is one status change. */
export const EXCEPTION_ACTIONS = [
  'HOLD',
  'RESUME',
  'RETURN',
  'RETURNED',
  'DAMAGED',
  'LOST',
] as const;
export type ExceptionAction = (typeof EXCEPTION_ACTIONS)[number];

export const EXCEPTION_ACTION_LABELS: Record<ExceptionAction, string> = {
  HOLD: 'Put on hold',
  RESUME: 'Resume',
  RETURN: 'Send back to origin',
  RETURNED: 'Mark returned',
  DAMAGED: 'Mark damaged',
  LOST: 'Mark lost',
};

export const EXCEPTION_ACTION_HINTS: Record<ExceptionAction, string> = {
  HOLD: 'Stops it moving on, e.g. for a weight or contents mismatch, until someone resumes it. Your reason is kept in its history.',
  RESUME: 'Takes it off hold, back to where it was before.',
  RETURN: 'Marks it as going back to the sender (return to origin). Its history keeps your reason.',
  RETURNED:
    'The goods are back with the sender. This is final. You can add return charges, issued as a debit note with GST.',
  DAMAGED:
    'Records that the goods are damaged. It can still be delivered or sent back; raise a claim for the customer if needed.',
  LOST: 'Records that the goods are lost. This is final; raise a claim for the customer.',
};

/** Actions that must say why. */
export const EXCEPTION_ACTIONS_NEEDING_NOTE: readonly ExceptionAction[] = [
  'HOLD',
  'RETURN',
  'DAMAGED',
  'LOST',
];

export const exceptionActionSchema = z
  .object({
    action: z.enum(EXCEPTION_ACTIONS),
    note: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().trim().max(300).optional(),
    ),
    /**
     * Charges for bringing it back, before GST, when marking it returned (decision 0066). Issued
     * as a debit note on the bilty, at its GST rate, to whoever it is billed to.
     */
    returnChargesPaise: z.preprocess(
      (v) => (v === null || v === '' || v === 0 ? undefined : v),
      z.number().int().min(1).max(100_000_000_00).optional(),
    ),
  })
  .superRefine((v, ctx) => {
    if (EXCEPTION_ACTIONS_NEEDING_NOTE.includes(v.action) && (!v.note || v.note.length < 3)) {
      ctx.addIssue({ code: 'custom', path: ['note'], message: 'Say why, for the record' });
    }
    if (v.returnChargesPaise && v.action !== 'RETURNED') {
      ctx.addIssue({
        code: 'custom',
        path: ['returnChargesPaise'],
        message: 'Return charges go with marking it returned',
      });
    }
  });
export type ExceptionActionInput = z.infer<typeof exceptionActionSchema>;

/**
 * The status an action moves to. Resume goes back to where it was held from. Hold is refused
 * while the bilty is on a load being prepared, so loads never carry a held bilty.
 */
export function exceptionTarget(
  action: ExceptionAction,
  bilty: { status: ShipmentStatus; heldFrom: ShipmentStatus | null },
): ShipmentStatus | null {
  const to: ShipmentStatus | null =
    action === 'HOLD'
      ? 'ON_HOLD'
      : action === 'RESUME'
        ? bilty.heldFrom
        : action === 'RETURN'
          ? 'RETURN_TO_ORIGIN'
          : action;
  if (!to) return null;
  if (action === 'HOLD' && bilty.status === 'MANIFESTED') return null;
  return canTransition(bilty.status, to, bilty.heldFrom ?? undefined) ? to : null;
}

/** The actions open to a bilty in its current status. */
export function exceptionActionsFor(bilty: {
  status: ShipmentStatus;
  heldFrom: ShipmentStatus | null;
}): ExceptionAction[] {
  return EXCEPTION_ACTIONS.filter((a) => exceptionTarget(a, bilty) !== null);
}
