import { z } from 'zod';

/**
 * Plans and subscriptions for the companies that use Railivo (decision 0072). The platform (the
 * company that runs Railivo) sets the plans; each company is on one, with a status. Prices are
 * the platform's to set: the defaults are only a starting point.
 */

export const PLAN_FEATURES = [
  'customerPortal',
  'accounts',
  'notifications',
  'customisation',
  'ownBrand',
  'bookingApi',
] as const;
export type PlanFeature = (typeof PLAN_FEATURES)[number];
export const PLAN_FEATURE_LABELS: Record<PlanFeature, string> = {
  customerPortal: 'Customer portal',
  accounts: 'Accounts and Tally export',
  notifications: 'WhatsApp and SMS messages',
  customisation: 'Custom fields, reports and print designs',
  ownBrand: 'Own brand and domain',
  bookingApi: 'Booking API',
};

export const SUBSCRIPTION_STATUSES = ['TRIAL', 'ACTIVE', 'SUSPENDED', 'CLOSED'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];
export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  TRIAL: 'On trial',
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  CLOSED: 'Closed',
};

/** Days a new company may use Railivo before its plan is charged. */
export const TRIAL_DAYS = 14;

const optionalCount = z.preprocess(
  (v) => (v === '' || v === undefined ? null : v),
  z.number().int().min(1).max(100_000).nullable(),
);

export const planInputSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{1,23}$/, 'Letters, digits and _ only, e.g. BUSINESS'),
  name: z.string().trim().min(2).max(40),
  description: z.preprocess(
    (v) => (typeof v === 'string' && !v.trim() ? undefined : v),
    z.string().trim().max(300).optional(),
  ),
  monthlyFeePaise: z.number().int().min(0).max(100_000_000_00),
  /** Bilties a month included in the fee. */
  includedBilties: z.number().int().min(0).max(10_000_000),
  /** What each bilty beyond those costs. */
  extraBiltyPaise: z.number().int().min(0).max(100_000_00),
  /** Most active branches and users; empty means no limit. */
  maxBranches: optionalCount,
  maxUsers: optionalCount,
  features: z.array(z.enum(PLAN_FEATURES)).default([]),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(999).default(0),
});
export type PlanInput = z.infer<typeof planInputSchema>;

export interface PlanDto extends Omit<PlanInput, 'description'> {
  id: string;
  description: string | null;
}

/**
 * Where to start: three plans, Starter for one office, Business for a growing company, Enterprise
 * for a large operator with its own brand. The platform changes names, prices and limits.
 */
export const DEFAULT_PLANS: PlanInput[] = [
  {
    code: 'STARTER',
    name: 'Starter',
    description: 'One office: bilties, loads, tracking and standard prints.',
    monthlyFeePaise: 2_999_00,
    includedBilties: 300,
    extraBiltyPaise: 5_00,
    maxBranches: 1,
    maxUsers: 5,
    features: [],
    isActive: true,
    sortOrder: 1,
  },
  {
    code: 'BUSINESS',
    name: 'Business',
    description: 'Growing companies: unlimited branches and users, customer portal, accounts.',
    monthlyFeePaise: 7_999_00,
    includedBilties: 1_500,
    extraBiltyPaise: 4_00,
    maxBranches: null,
    maxUsers: null,
    features: ['customerPortal', 'accounts', 'notifications', 'customisation'],
    isActive: true,
    sortOrder: 2,
  },
  {
    code: 'ENTERPRISE',
    name: 'Enterprise',
    description: 'Large operators: everything, with their own brand, domain and booking API.',
    monthlyFeePaise: 19_999_00,
    includedBilties: 5_000,
    extraBiltyPaise: 3_00,
    maxBranches: null,
    maxUsers: null,
    features: [...PLAN_FEATURES],
    isActive: true,
    sortOrder: 3,
  },
];

/** What a month costs: the fee, plus each bilty beyond those included. */
export function monthCharge(
  plan: Pick<PlanInput, 'monthlyFeePaise' | 'includedBilties' | 'extraBiltyPaise'>,
  bilties: number,
): { feePaise: number; extraBilties: number; usagePaise: number; totalPaise: number } {
  const extraBilties = Math.max(0, bilties - plan.includedBilties);
  const usagePaise = extraBilties * plan.extraBiltyPaise;
  return {
    feePaise: plan.monthlyFeePaise,
    extraBilties,
    usagePaise,
    totalPaise: plan.monthlyFeePaise + usagePaise,
  };
}

/** A company as the platform sees it. */
export interface PlatformTenantDto {
  id: string;
  slug: string;
  name: string;
  isPlatform: boolean;
  status: SubscriptionStatus;
  plan: { code: string; name: string } | null;
  trialEndsAt: string | null;
  createdAt: string;
  /** Active users and branches, against the plan's limits. */
  users: number;
  branches: number;
  /** Bilties booked this month (India time), against those included. */
  biltiesThisMonth: number;
}

/** A company's own view of its plan and use (Settings → Plan and billing). */
export interface BillingDto {
  status: SubscriptionStatus;
  trialEndsAt: string | null;
  plan: PlanDto | null;
  usage: { month: string; bilties: number; users: number; branches: number };
  /** What this month will cost so far, at the plan's prices. */
  estimate: ReturnType<typeof monthCharge> | null;
}

export const tenantPlanSchema = z.object({
  planCode: z.string().trim().min(2).max(24),
  status: z.enum(SUBSCRIPTION_STATUSES),
  /** For a trial: when it ends. */
  trialEndsAt: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z.iso.date().nullable(),
  ),
});
export type TenantPlanInput = z.infer<typeof tenantPlanSchema>;

/** Whether the plan allows one more, given how many there are now. */
export function withinLimit(limit: number | null | undefined, current: number): boolean {
  return limit === null || limit === undefined || current < limit;
}
