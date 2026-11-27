import { z } from 'zod';
import { PAYMENT_MODES, type PaymentMode } from './delivery';
import { formatInr } from './money';

/**
 * Commissions (decision 0061). Each company sets its own rules: who earns, on what, and how much.
 * A commission is earned when the bilty is delivered. The most specific rule wins: one for a named
 * agent or staff member beats one for everyone, and one for a named customer beats one for all.
 */

export const COMMISSION_EARNERS = ['ORIGIN_AGENT', 'DESTINATION_AGENT', 'STAFF'] as const;
export type CommissionEarner = (typeof COMMISSION_EARNERS)[number];
export const COMMISSION_EARNER_LABELS: Record<CommissionEarner, string> = {
  ORIGIN_AGENT: 'Agent at the loading station',
  DESTINATION_AGENT: 'Agent at the destination',
  STAFF: 'Staff member who booked the bilty',
};

export const COMMISSION_BASES = [
  'PERCENT_OF_FREIGHT',
  'PER_KG',
  'PER_PACKAGE',
  'PER_BILTY',
] as const;
export type CommissionBasis = (typeof COMMISSION_BASES)[number];
export const COMMISSION_BASIS_LABELS: Record<CommissionBasis, string> = {
  PERCENT_OF_FREIGHT: 'Percent of freight',
  PER_KG: 'Amount per kg (chargeable weight)',
  PER_PACKAGE: 'Amount per package',
  PER_BILTY: 'Fixed amount per bilty',
};

const optionalId = z.preprocess(
  (v) => (v === null || v === '' ? undefined : v),
  z.uuid().optional(),
);

export const commissionRuleInputSchema = z
  .object({
    name: z.string().trim().min(2, 'Give the rule a name').max(80),
    earner: z.enum(COMMISSION_EARNERS, 'Choose who earns'),
    /** One agent (for agent rules) or one staff member (for staff rules); empty means all. */
    earnerId: optionalId,
    /** Only bilties billed to this customer; empty means every customer. */
    partyId: optionalId,
    basis: z.enum(COMMISSION_BASES, 'Choose how it is worked out'),
    /** Percent in hundredths (250 = 2.5%), or paise for the per-kg, per-package and per-bilty kinds. */
    value: z.number().int().min(1, 'Enter the rate').max(100_000_00),
    isActive: z.boolean().default(true),
  })
  .superRefine((r, ctx) => {
    if (r.basis === 'PERCENT_OF_FREIGHT' && r.value > 10_000) {
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'At most 100%' });
    }
  });
export type CommissionRuleInput = z.infer<typeof commissionRuleInputSchema>;

export interface CommissionRuleDto {
  id: string;
  name: string;
  earner: CommissionEarner;
  /** The named agent or staff member, or null for all. */
  earnerRef: { id: string; name: string } | null;
  /** The named customer, or null for every customer. */
  party: { id: string; name: string } | null;
  basis: CommissionBasis;
  value: number;
  isActive: boolean;
}

/** People and customers a rule can name. */
export interface CommissionOptionsDto {
  agents: { id: string; name: string }[];
  staff: { id: string; name: string }[];
  parties: { id: string; name: string }[];
}

/** The rate in words, e.g. "2.5% of freight" or "₹1.50 per kg". */
export function commissionRateText(basis: CommissionBasis, value: number): string {
  switch (basis) {
    case 'PERCENT_OF_FREIGHT':
      return `${value / 100}% of freight`;
    case 'PER_KG':
      return `${formatInr(value)} per kg`;
    case 'PER_PACKAGE':
      return `${formatInr(value)} per package`;
    case 'PER_BILTY':
      return `${formatInr(value)} per bilty`;
  }
}

/** What a rule pays on one bilty, in paise. */
export function commissionAmount(
  basis: CommissionBasis,
  value: number,
  bilty: { freightPaise: number; chargeableWeightGrams: number; packages: number },
): number {
  switch (basis) {
    case 'PERCENT_OF_FREIGHT':
      return Math.round((bilty.freightPaise * value) / 10_000);
    case 'PER_KG':
      return Math.round((bilty.chargeableWeightGrams * value) / 1000);
    case 'PER_PACKAGE':
      return bilty.packages * value;
    case 'PER_BILTY':
      return value;
  }
}

/**
 * The rule that applies to one earner on one bilty: the most specific active rule. Naming the
 * person counts for more than naming the customer; between equals, the newest rule wins.
 */
export function pickCommissionRule<
  R extends {
    earner: string;
    earnerId: string | null;
    partyId: string | null;
    isActive: boolean;
    createdAt: Date | string;
  },
>(
  rules: readonly R[],
  who: { earner: CommissionEarner; earnerId: string; partyId: string | null },
): R | null {
  let best: R | null = null;
  let bestScore = -1;
  for (const r of rules) {
    if (!r.isActive || r.earner !== who.earner) continue;
    if (r.earnerId && r.earnerId !== who.earnerId) continue;
    if (r.partyId && r.partyId !== who.partyId) continue;
    const score = (r.earnerId ? 2 : 0) + (r.partyId ? 1 : 0);
    if (
      score > bestScore ||
      (score === bestScore && best && new Date(r.createdAt) > new Date(best.createdAt))
    ) {
      best = r;
      bestScore = score;
    }
  }
  return best;
}

/** An agent's own commissions in their area (decision 0064): one month, and recent months' totals. */
export interface AgentCommissionsDto {
  /** The month shown, YYYY-MM (India time). */
  month: string;
  totalPaise: number;
  rows: {
    biltyNumber: string;
    earnedAt: string;
    earner: CommissionEarner;
    rateText: string;
    amountPaise: number;
    /** Paid to the agent (decision 0065). */
    paid: boolean;
  }[];
  /** The last 12 months with any commission, newest first. */
  months: { month: string; totalPaise: number; bilties: number }[];
}

/** A YYYY-MM month, or the current one in India when missing or malformed. */
export function commissionMonth(value: string | undefined, now = new Date()): string {
  if (value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return value;
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
}

/* ---------- Paying commissions (decision 0065) ---------- */

/** Who is paid: an agent (for both their loading and destination commissions) or a staff member. */
export const COMMISSION_PAYEES = ['AGENT', 'STAFF'] as const;
export type CommissionPayee = (typeof COMMISSION_PAYEES)[number];

/** The payee a commission is owed to. */
export function payeeOf(earner: CommissionEarner): CommissionPayee {
  return earner === 'STAFF' ? 'STAFF' : 'AGENT';
}

const blank = (v: unknown) => (typeof v === 'string' && !v.trim() ? undefined : v);

/** A payment covering the ticked commissions in full; its amount is what they add up to. */
export const commissionPaymentSchema = z.object({
  payee: z.enum(COMMISSION_PAYEES),
  payeeId: z.uuid(),
  commissionIds: z.array(z.uuid()).min(1, 'Tick the commissions this pays').max(1000),
  paidOn: z.iso.date('Enter the date paid'),
  mode: z.enum(PAYMENT_MODES, 'Choose how it was paid'),
  reference: z.preprocess(blank, z.string().trim().max(80).optional()),
  note: z.preprocess(blank, z.string().trim().max(300).optional()),
});
export type CommissionPaymentInput = z.infer<typeof commissionPaymentSchema>;

export const commissionPaymentCancelSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason').max(300),
});

export interface CommissionPaymentDto {
  id: string;
  payee: CommissionPayee;
  payeeId: string;
  name: string;
  amountPaise: number;
  paidOn: string;
  mode: PaymentMode;
  reference: string | null;
  note: string | null;
  /** How many commissions it paid. */
  commissions: number;
  createdByName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
}

/** What is still owed, by person, and recent payments. */
export interface CommissionsToPayDto {
  payees: {
    payee: CommissionPayee;
    payeeId: string;
    name: string;
    unpaidPaise: number;
    commissions: {
      id: string;
      biltyNumber: string;
      earnedAt: string;
      earner: CommissionEarner;
      rateText: string;
      amountPaise: number;
    }[];
  }[];
  payments: CommissionPaymentDto[];
}
