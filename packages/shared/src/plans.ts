import { z } from 'zod';
import { PAYMENT_MODES } from './delivery';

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
  /** Its own web address, if it has one (decision 0076). */
  customDomain: string | null;
  /** Its wallet with the platform (decision 0073). */
  walletBalancePaise: number;
  overdue: boolean;
}

/** A company's own view of its plan and use (Settings → Plan and billing). */
export interface BillingDto {
  status: SubscriptionStatus;
  trialEndsAt: string | null;
  plan: PlanDto | null;
  usage: { month: string; bilties: number; users: number; branches: number };
  /** What this month will cost so far, at the plan's prices. */
  estimate: ReturnType<typeof monthCharge> | null;
  /** The company's wallet with the platform (decision 0073). */
  wallet: TenantWalletDto;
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

/* ---------- Company wallets and the monthly charge (decision 0073) ---------- */

export const TENANT_ENTRY_KINDS = ['TOPUP', 'REFUND', 'FEE', 'USAGE', 'GST', 'ADJUSTMENT'] as const;
export type TenantEntryKind = (typeof TENANT_ENTRY_KINDS)[number];
export const TENANT_ENTRY_KIND_LABELS: Record<TenantEntryKind, string> = {
  TOPUP: 'Money added',
  REFUND: 'Money given back',
  FEE: 'Monthly plan fee',
  USAGE: 'Extra bilties',
  GST: 'GST on the month',
  ADJUSTMENT: 'Adjustment',
};

const blankText = (v: unknown) => (typeof v === 'string' && !v.trim() ? undefined : v);

/** Money a company pays the platform into its wallet, money given back, or a correction. */
export const tenantWalletEntrySchema = z
  .object({
    kind: z.enum(['TOPUP', 'REFUND', 'ADJUSTMENT']),
    /** Plus for money in and credits, minus for money out and extra charges. */
    amountPaise: z
      .number()
      .int()
      .refine((v) => v !== 0, 'Enter the amount')
      .refine((v) => Math.abs(v) <= 100_000_000_00, 'Too large'),
    entryDate: z.iso.date('Enter the date'),
    mode: z.preprocess(blankText, z.enum(PAYMENT_MODES).optional()),
    reference: z.preprocess(blankText, z.string().trim().max(80).optional()),
    note: z.preprocess(blankText, z.string().trim().max(300).optional()),
  })
  .superRefine((e, ctx) => {
    if (e.kind !== 'ADJUSTMENT' && e.amountPaise < 0) {
      ctx.addIssue({ code: 'custom', path: ['amountPaise'], message: 'Enter the amount' });
    }
    if (e.kind !== 'ADJUSTMENT' && !e.mode) {
      ctx.addIssue({
        code: 'custom',
        path: ['mode'],
        message: 'Choose how the money came or went',
      });
    }
    if (e.kind === 'ADJUSTMENT' && !e.note) {
      ctx.addIssue({ code: 'custom', path: ['note'], message: 'Say why, for the record' });
    }
  });
export type TenantWalletEntryInput = z.infer<typeof tenantWalletEntrySchema>;

export const tenantCreditSchema = z.object({
  creditLimitPaise: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z.number().int().min(0).max(100_000_000_00).nullable(),
  ),
});

export interface TenantWalletDto {
  balancePaise: number;
  creditLimitPaise: number | null;
  /** Below zero beyond the credit allowed: the company owes the platform. */
  overdue: boolean;
  entries: {
    id: string;
    kind: TenantEntryKind;
    amountPaise: number;
    entryDate: string;
    /** For charges: the month charged, YYYY-MM. */
    periodMonth: string | null;
    /** The tax invoice a monthly charge belongs to (decision 0077). */
    invoice: { id: string; number: string } | null;
    mode: string | null;
    reference: string | null;
    note: string | null;
    createdByName: string | null;
    cancelledAt: string | null;
  }[];
}

/** The month before the given YYYY-MM. */
export function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Charging a month now (platform), as YYYY-MM. */
export const chargeMonthSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Choose a month'),
});

/* ---------- Signing up (decision 0074) ---------- */

/** The short code a company signs in with, e.g. "shah-cargo". */
export const companyCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z][a-z0-9-]{2,29}$/,
    'Use 3 to 30 small letters, digits or -, starting with a letter, e.g. shah-cargo',
  );

/** A logistics company asking to use Railivo; the platform approves it (decision 0074). */
export const signupSchema = z.object({
  companyName: z.string().trim().min(2, 'Enter your company’s name').max(120),
  companyCode: companyCodeSchema,
  contactName: z.string().trim().min(2, 'Enter your name').max(80),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  mobile: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, '').slice(-10))
    .refine((v) => /^[6-9]\d{9}$/.test(v), 'Enter a 10-digit mobile number'),
  city: z.preprocess(blankText, z.string().trim().max(80).optional()),
  planCode: z.string().trim().toUpperCase().min(2).max(24),
  message: z.preprocess(blankText, z.string().trim().max(1000).optional()),
});
export type SignupInput = z.infer<typeof signupSchema>;

export const SIGNUP_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type SignupStatus = (typeof SIGNUP_STATUSES)[number];

export interface SignupDto extends SignupInput {
  id: string;
  status: SignupStatus;
  createdAt: string;
  decidedAt: string | null;
  decidedByName: string | null;
  reason: string | null;
  tenantId: string | null;
}

/** Shown once to the platform when a company is approved, to send to its first user. */
export interface SignupApprovedDto {
  companyCode: string;
  email: string;
  temporaryPassword: string;
  trialEndsAt: string;
  /** The sign-in was emailed to them (decision 0079); otherwise send it by hand. */
  emailed: boolean;
}

/** The plans a company can choose when signing up: name, price and what is included. */
export type PublicPlanDto = Pick<
  PlanDto,
  | 'code'
  | 'name'
  | 'description'
  | 'monthlyFeePaise'
  | 'includedBilties'
  | 'extraBiltyPaise'
  | 'maxBranches'
  | 'maxUsers'
  | 'features'
>;

/* ---------- Own brand and domain (decision 0076) ---------- */

/** A company's own name and logo, shown instead of Railivo's when its plan includes it. */
export interface BrandDto {
  name: string;
  /** A short-lived link to its logo, or null for none. */
  logoUrl: string | null;
}

/** What a web address belongs to: a company with its own domain, and its brand if it has one. */
export interface SiteDto {
  /** The company code its pages and sign-in use. */
  slug: string;
  brand: BrandDto | null;
}

/** A web address a company's own site is served on, e.g. parcel.shahcargo.in. */
export const customDomainSchema = z.object({
  customDomain: z.preprocess(
    (v) => (typeof v === 'string' && !v.trim() ? null : v),
    z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/,
        'Enter a web address like parcel.yourcompany.in, without https://',
      )
      .nullable(),
  ),
});

/* ---------- GST on subscriptions (decision 0077) ---------- */

/** GST on Railivo's subscription charges: 18% (owner, 2026-12-04). */
export const SUBSCRIPTION_GST_BPS = 1_800;
/** The service code printed on subscription invoices; to be confirmed by the CA. */
export const SUBSCRIPTION_SAC = '998314';

export interface InvoiceParty {
  name: string;
  gstin: string | null;
  stateCode: string;
  address: string | null;
}

/** A tax invoice from the platform to a company for one month of its plan. */
export interface SubscriptionInvoiceDto {
  id: string;
  number: string;
  /** The month billed, YYYY-MM. */
  month: string;
  invoiceDate: string;
  tenant: { id: string; name: string };
  supplier: InvoiceParty;
  recipient: InvoiceParty;
  lines: { description: string; sac: string; taxablePaise: number }[];
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  totalPaise: number;
  taxType: string;
  placeOfSupply: string;
  cancelledAt: string | null;
  cancelReason: string | null;
}
