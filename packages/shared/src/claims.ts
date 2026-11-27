import { z } from 'zod';
import { trackQuerySchema } from './loads';

/**
 * Claims for damage, shortage or loss (docs/PLAN.md 5.7, decision 0051). The customer raises one
 * from their portal, or the office for them; the office looks into it and settles it with an
 * amount, or rejects it with a reason.
 */

export const CLAIM_KINDS = ['DAMAGE', 'SHORTAGE', 'LOSS'] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];
export const CLAIM_KIND_LABELS: Record<ClaimKind, string> = {
  DAMAGE: 'Damaged',
  SHORTAGE: 'Short (packages missing)',
  LOSS: 'Lost',
};

export const CLAIM_STATUSES = ['OPEN', 'INVESTIGATING', 'SETTLED', 'REJECTED'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  OPEN: 'Open',
  INVESTIGATING: 'Being looked into',
  SETTLED: 'Settled',
  REJECTED: 'Rejected',
};

/** The only moves a claim can make. Settled and rejected are final. */
export const CLAIM_TRANSITIONS: Record<ClaimStatus, readonly ClaimStatus[]> = {
  OPEN: ['INVESTIGATING', 'SETTLED', 'REJECTED'],
  INVESTIGATING: ['SETTLED', 'REJECTED'],
  SETTLED: [],
  REJECTED: [],
};

export function canMoveClaim(from: ClaimStatus, to: ClaimStatus): boolean {
  return CLAIM_TRANSITIONS[from].includes(to);
}

/** Who raised it: the customer from their portal, or the office on their behalf. */
export const CLAIM_RAISED_BY = ['CUSTOMER', 'OFFICE'] as const;
export type ClaimRaisedBy = (typeof CLAIM_RAISED_BY)[number];

const blankToUndefined = (v: unknown) =>
  v === null || (typeof v === 'string' && v.trim() === '') ? undefined : v;
const amount = z.coerce.number().int().min(0).max(100_000_000_00);

export const claimInputSchema = z.object({
  biltyId: z.uuid('Choose the bilty'),
  kind: z.enum(CLAIM_KINDS, 'Choose what happened'),
  description: z.string().trim().min(10, 'Say what happened, in a sentence or two').max(2000),
  /** What the customer asks for, in paise; empty if they haven't said. */
  claimedPaise: z.preprocess(blankToUndefined, amount.optional()),
});
export type ClaimInput = z.infer<typeof claimInputSchema>;

export const claimInvestigateSchema = z.object({
  note: z.preprocess(blankToUndefined, z.string().trim().max(500).optional()),
});
export type ClaimInvestigateInput = z.infer<typeof claimInvestigateSchema>;

export const claimSettleSchema = z.object({
  /** What is paid or credited to the customer, in paise. */
  settledPaise: amount,
  note: z.string().trim().min(3, 'Say how it was settled, for the record').max(500),
  /**
   * Issue a credit note on the bilty for this amount, GST included (decision 0060). Off when it
   * is paid another way, e.g. by an insurer.
   */
  creditNote: z.boolean().default(true),
});
export type ClaimSettleInput = z.infer<typeof claimSettleSchema>;

export const claimRejectSchema = z.object({
  reason: z.string().trim().min(3, 'Say why; the customer sees it').max(500),
});
export type ClaimRejectInput = z.infer<typeof claimRejectSchema>;

export interface ClaimDto {
  id: string;
  number: string;
  bilty: { id: string; number: string };
  /** The customer it belongs to, when the bilty's sender or receiver is a saved customer. */
  party: { id: string; name: string } | null;
  kind: ClaimKind;
  status: ClaimStatus;
  description: string;
  claimedPaise: number | null;
  settledPaise: number | null;
  /** How it was settled, or why it was rejected. */
  resolution: string | null;
  /** The office's working note when it started looking into it; not shown to the customer. */
  investigationNote: string | null;
  raisedBy: ClaimRaisedBy;
  raisedByName: string | null;
  createdAt: string;
  resolvedAt: string | null;
  /** The credit note issued when it was settled. */
  creditNote: { id: string; number: string } | null;
}

/** A claim as the customer sees it in their portal: no office notes or staff names. */
export type PortalClaimDto = Omit<ClaimDto, 'investigationNote' | 'raisedByName' | 'party'>;

export function toPortalClaim(c: ClaimDto): PortalClaimDto {
  const { investigationNote: _n, raisedByName: _r, party: _p, ...rest } = c;
  return rest;
}

/** What the customer reads about their claim's progress. */
export function claimMessage(c: Pick<ClaimDto, 'status'>): string {
  switch (c.status) {
    case 'OPEN':
      return 'We have your claim and will look into it soon.';
    case 'INVESTIGATING':
      return 'We are looking into it and will tell you what we find.';
    case 'SETTLED':
      return 'This claim is settled.';
    case 'REJECTED':
      return 'This claim was not accepted. Call the office if you have questions.';
  }
}

/* ---------- From the tracking page, without logging in (decision 0063) ---------- */

/** A complaint from someone who has the bilty number and the sender's or receiver's mobile. */
export const publicClaimSchema = trackQuerySchema.extend({
  kind: z.enum(CLAIM_KINDS, 'Choose what happened'),
  description: z.string().trim().min(10, 'Say what happened, in a sentence or two').max(2000),
  claimedPaise: z.preprocess(blankToUndefined, amount.optional()),
  /** Who is complaining, so the office knows whom to call back. */
  name: z.preprocess(blankToUndefined, z.string().trim().min(2).max(80).optional()),
});
export type PublicClaimInput = z.infer<typeof publicClaimSchema>;

/** A complaint as the tracking page shows it: no office notes, names or customer details. */
export interface PublicClaimDto {
  number: string;
  kind: ClaimKind;
  status: ClaimStatus;
  createdAt: string;
  /** What the customer reads about where it stands. */
  message: string;
  settledPaise: number | null;
  /** How it was settled, or why it was rejected. */
  resolution: string | null;
}

export function toPublicClaim(c: {
  number: string;
  kind: string;
  status: string;
  createdAt: Date;
  settledPaise: number | null;
  resolution: string | null;
}): PublicClaimDto {
  const status = c.status as ClaimStatus;
  return {
    number: c.number,
    kind: c.kind as ClaimKind,
    status,
    createdAt: c.createdAt.toISOString(),
    message: claimMessage({ status }),
    settledPaise: status === 'SETTLED' ? c.settledPaise : null,
    resolution: status === 'SETTLED' || status === 'REJECTED' ? c.resolution : null,
  };
}
