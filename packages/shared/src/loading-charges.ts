import { z } from 'zod';
import { PAYMENT_MODES, type PaymentMode } from './delivery';

/** What loading at a hub cost, and paying the loading agent for it (docs/PLAN.md 5.5a). */

export const DEFAULT_LOADING_CHARGE_TYPES = [
  'Local cartage',
  'Labour / hamali',
  'Railway freight',
  'Lease charge',
  'Other',
] as const;

export const LOADING_CHARGE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type LoadingChargeStatus = (typeof LOADING_CHARGE_STATUSES)[number];
export const LOADING_CHARGE_STATUS_LABELS: Record<LoadingChargeStatus, string> = {
  PENDING: 'Waiting for approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

export const BILLING_CYCLES = ['WEEKLY', 'MONTHLY'] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];
export const BILLING_CYCLE_LABELS: Record<BillingCycle, string> = {
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
};

function blank(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}
const optionalText = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());
const optionalId = () => z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional());
const paise = z.number().int().min(1, 'Enter an amount').max(100_000_000_00);

export const loadingChargeInputSchema = z
  .object({
    /** The loading agent who is owed the money. */
    agentId: z.uuid('Choose the loading agent'),
    loadId: optionalId(),
    dispatchId: optionalId(),
    type: z.string().trim().min(1, 'Choose what the charge is for').max(60),
    amountPaise: paise,
    chargedOn: z.iso.date('Enter the date'),
    note: optionalText(300),
  })
  .refine((c) => !!c.loadId !== !!c.dispatchId, {
    message: 'A charge belongs to one load or one dispatch',
    path: ['loadId'],
  });
export type LoadingChargeInput = z.infer<typeof loadingChargeInputSchema>;

export const rejectChargeSchema = z.object({
  reason: z.string().trim().min(3, 'Say why').max(300),
});

export const approveChargesSchema = z.object({
  chargeIds: z.array(z.uuid()).min(1, 'Tick at least one charge').max(500),
});

export const loadingPaymentInputSchema = z.object({
  agentId: z.uuid(),
  amountPaise: paise,
  paidOn: z.iso.date('Enter the date'),
  mode: z.enum(PAYMENT_MODES),
  reference: optionalText(80),
  note: optionalText(300),
});
export type LoadingPaymentInput = z.infer<typeof loadingPaymentInputSchema>;

export const cancelLoadingPaymentSchema = z.object({
  reason: z.string().trim().min(3, 'Say why').max(300),
});

export const loadingAgentSettingsSchema = z.object({
  billingCycle: z.enum(BILLING_CYCLES),
});

/* ---------- Shapes returned by the API ---------- */

export interface LoadingChargeDto {
  id: string;
  agent: { id: string; name: string };
  load: { id: string; number: string; trainNumber: string | null } | null;
  dispatch: { id: string; number: string } | null;
  type: string;
  amountPaise: number;
  /** How much of it payments have settled. */
  paidPaise: number;
  chargedOn: string;
  note: string | null;
  status: LoadingChargeStatus;
  source: 'OFFICE' | 'AGENT';
  enteredByName: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  rejectReason: string | null;
  createdAt: string;
}

export interface LoadingPaymentDto {
  id: string;
  amountPaise: number;
  paidOn: string;
  mode: PaymentMode;
  reference: string | null;
  note: string | null;
  createdByName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
}

export interface LoadingAgentBalance {
  agent: { id: string; name: string; phone: string };
  billingCycle: BillingCycle;
  approvedPaise: number;
  paidPaise: number;
  /** Approved charges not yet paid. */
  balancePaise: number;
  pendingCount: number;
  pendingPaise: number;
}

export interface LoadingStatementLine {
  date: string;
  kind: 'CHARGE' | 'PAYMENT';
  id: string;
  description: string;
  /** Charges add to what is owed; payments reduce it. */
  chargePaise: number;
  paymentPaise: number;
  balancePaise: number;
}

export interface LoadingStatement {
  agent: { id: string; name: string; phone: string };
  billingCycle: BillingCycle;
  from: string;
  to: string;
  openingPaise: number;
  closingPaise: number;
  lines: LoadingStatementLine[];
  byType: { type: string; amountPaise: number }[];
  /** Waiting for approval, not in the balance yet. */
  pending: LoadingChargeDto[];
  payments: LoadingPaymentDto[];
}

/** Spreads a payment over charges, oldest first. Returns paise per charge id. */
export function allocateOldestFirst(
  charges: { id: string; owedPaise: number }[],
  amountPaise: number,
): Map<string, number> {
  const out = new Map<string, number>();
  let left = amountPaise;
  for (const c of charges) {
    if (left <= 0) break;
    const take = Math.min(c.owedPaise, left);
    if (take > 0) {
      out.set(c.id, take);
      left -= take;
    }
  }
  return out;
}

/** The current statement period for a billing cycle (Monday–Sunday, or the calendar month). */
export function currentPeriod(cycle: BillingCycle, today: string): { from: string; to: string } {
  const d = new Date(`${today}T00:00:00Z`);
  if (cycle === 'MONTHLY') {
    const from = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    const to = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
    return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
  }
  const monday = new Date(d);
  monday.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return { from: monday.toISOString().slice(0, 10), to: sunday.toISOString().slice(0, 10) };
}

/** The period before `period` of the same length kind. */
export function previousPeriod(
  cycle: BillingCycle,
  period: { from: string },
): { from: string; to: string } {
  const d = new Date(`${period.from}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return currentPeriod(cycle, d.toISOString().slice(0, 10));
}
