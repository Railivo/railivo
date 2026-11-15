import { z } from 'zod';
import { CHARGE_FORMULA_NAMES } from './charge-formulas';
import { customValuesSchema, formulaProblem, type StoredCustomValues } from './custom-fields';
import type { DeliveryInfo } from './delivery';
import { calculateGst, type GstResult, gstinProblem, INDIAN_STATES, stateByCode } from './gst';
import type { BiltyHubInfo } from './hubs';
import { DEFAULT_LOADING_CHARGE_TYPES } from './loading-charges';
import type { StationRef } from './masters';
import { numberTemplateProblems } from './numbering';
import type { ShipmentStatus } from './statuses';

/* ---------- Fixed lists ---------- */

export const TRANSPORT_MODES = ['RAIL', 'ROAD', 'AIR'] as const;
export type TransportMode = (typeof TRANSPORT_MODES)[number];
export const TRANSPORT_MODE_LABELS: Record<TransportMode, string> = {
  RAIL: 'Rail',
  ROAD: 'Road',
  AIR: 'Air',
};
/** Defaults for a new tenant; every value is editable in Settings → Transport modes. */
export const DEFAULT_MODE_SETTINGS: Record<
  TransportMode,
  {
    enabled: boolean;
    code: string;
    gstRateBps: number;
    vehicleLabel: string;
    sacCode: string | null;
  }
> = {
  RAIL: { enabled: true, code: 'RAIL', gstRateBps: 500, vehicleLabel: 'Train no.', sacCode: null },
  ROAD: { enabled: false, code: 'ROAD', gstRateBps: 500, vehicleLabel: 'Truck no.', sacCode: null },
  AIR: {
    enabled: false,
    code: 'AIR',
    gstRateBps: 1800,
    vehicleLabel: 'Flight / AWB no.',
    sacCode: null,
  },
};

export const PAYMENT_TYPES = ['TO_PAY', 'PAID', 'TBB'] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];
export const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
  TO_PAY: 'To Pay',
  PAID: 'Paid',
  TBB: 'TBB (to be billed)',
};

export const PARTY_ROLES = ['CONSIGNOR', 'CONSIGNEE'] as const;
export type PartyRole = (typeof PARTY_ROLES)[number];

/** Paid → consignor is billed, To Pay → consignee, TBB → whichever is the credit customer. */
export function billedPartyRole(paymentType: PaymentType, billTo?: PartyRole | null): PartyRole {
  if (paymentType === 'PAID') return 'CONSIGNOR';
  if (paymentType === 'TO_PAY') return 'CONSIGNEE';
  return billTo ?? 'CONSIGNOR';
}

export const CREDIT_CYCLES = ['WEEKLY', 'FORTNIGHTLY', 'MONTHLY', 'BIMONTHLY'] as const;
export type CreditCycle = (typeof CREDIT_CYCLES)[number];
export const CREDIT_CYCLE_LABELS: Record<CreditCycle, string> = {
  WEEKLY: 'Weekly',
  FORTNIGHTLY: 'Every two weeks',
  MONTHLY: 'Monthly',
  BIMONTHLY: 'Every two months',
};

export const DELIVERY_TYPES = ['STATION', 'DOOR'] as const;
export type DeliveryType = (typeof DELIVERY_TYPES)[number];
export const DELIVERY_TYPE_LABELS: Record<DeliveryType, string> = {
  STATION: 'Station / self-collect',
  DOOR: 'Door delivery',
};

export const RISK_TYPES = ['OWNER', 'INSURED'] as const;
export type RiskType = (typeof RISK_TYPES)[number];

export const RATE_BASES = ['PER_KG', 'FIXED'] as const;
export type RateBasis = (typeof RATE_BASES)[number];

export const DEFAULT_CHARGE_TYPES = [
  'Service charge',
  'Pickup charge',
  'Delivery charge',
  'Loading / unloading',
  'Packing charge',
  'Docket charge',
  'Insurance',
  'Hamali',
  'Other charges',
] as const;

export const DEFAULT_PRINT_COPIES = ['Shipper', 'Consignor', 'Consignee', 'Accounts'] as const;

/* ---------- Helpers for schemas ---------- */

function blankToUndefined(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}
function optionalText(max: number) {
  return z.preprocess(blankToUndefined, z.string().trim().max(max).optional());
}
function nullableId() {
  return z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional());
}
const paise = z.number().int().min(0).max(100_000_000_00);

const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9][0-9 -]{6,18}$/, 'Enter a valid phone number');

export const gstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .transform((v) => v.replace(/\s/g, ''))
  .superRefine((value, ctx) => {
    const problem = gstinProblem(value);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  });

const optionalGstin = z.preprocess(blankToUndefined, gstinSchema.optional());

const stateCode = z
  .string()
  .refine((code) => INDIAN_STATES.some((s) => s.code === code), 'Choose a state');

/* ---------- Settings ---------- */

export const companyProfileSchema = z
  .object({
    legalName: z.string().trim().min(1, 'Company name is required').max(150),
    brandName: optionalText(100),
    tagline: optionalText(150),
    /** Short code used in bilty numbers, e.g. NL. */
    tenantCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{1,6}$/, 'Use 1 to 6 letters or digits, e.g. NL'),
    pan: z.preprocess(
      blankToUndefined,
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'PAN looks like ABCDE1234F')
        .optional(),
    ),
    phone: z.preprocess(blankToUndefined, phone.optional()),
    email: z.preprocess(
      blankToUndefined,
      z.string().trim().toLowerCase().pipe(z.email()).optional(),
    ),
    website: optionalText(200),
    bankName: optionalText(100),
    bankAccountNumber: z.preprocess(
      blankToUndefined,
      z
        .string()
        .trim()
        .regex(/^\d{6,20}$/, 'Account number should be 6 to 20 digits')
        .optional(),
    ),
    bankIfsc: z.preprocess(
      blankToUndefined,
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'IFSC looks like SBIN0000463')
        .optional(),
    ),
    /** UPI ID for the payment QR printed on bilties, e.g. naadlogistics@sbi. */
    upiId: z.preprocess(
      blankToUndefined,
      z
        .string()
        .trim()
        .regex(/^[\w.-]{2,}@[a-zA-Z]{2,}$/, 'UPI ID looks like name@bank')
        .optional(),
    ),
    jurisdictionCity: optionalText(80),
    /** One condition per line; printed as a numbered list. */
    terms: optionalText(5000),
    numberTemplate: z.string().trim().min(1).max(80),
    sequencePadding: z.coerce.number().int().min(1).max(10),
    /** Copy names in print order. */
    printCopies: z.array(z.string().trim().min(1).max(30)).min(1).max(6),
    /** What loading agents can charge for at a hub (docs/PLAN.md 5.5a). */
    loadingChargeTypes: z
      .array(z.string().trim().min(1).max(60))
      .min(1, 'Keep at least one type')
      .max(20)
      .default([...DEFAULT_LOADING_CHARGE_TYPES]),
    /** Warn on bilties at or above this declared value without an e-way bill; 0 turns it off. */
    ewayBillThresholdPaise: paise,
    /** Round bilty grand totals to the nearest rupee (docs/PLAN.md 5.11). */
    roundOffTotals: z.boolean().default(false),
    /** A fixed rail freight more than this % below the rate master needs approval (decision 0031). */
    floorDiscountPercent: z.preprocess(
      (v) => (v === '' || v === undefined ? null : v),
      z.coerce.number().int().min(1, 'At least 1%').max(90, 'At most 90%').nullable(),
    ),
    /** Copies printed without amounts ("As agreed"), e.g. the consignee's copy. */
    hideAmountsOnCopies: z.array(z.string().trim().min(1).max(30)).max(6).default([]),
  })
  .superRefine((profile, ctx) => {
    for (const message of numberTemplateProblems(profile.numberTemplate).errors) {
      ctx.addIssue({ code: 'custom', message, path: ['numberTemplate'] });
    }
  });
export type CompanyProfileInput = z.infer<typeof companyProfileSchema>;

export const branchInputSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{1,8}$/, 'Use 1 to 8 letters or digits, e.g. RJT'),
    name: z.string().trim().min(1, 'Name is required').max(100),
    address: optionalText(400),
    city: z.string().trim().min(1, 'City is required').max(80),
    stateCode,
    gstin: optionalGstin,
    phone: z.preprocess(blankToUndefined, phone.optional()),
    isActive: z.boolean().default(true),
  })
  .superRefine((branch, ctx) => {
    if (branch.gstin && branch.gstin.slice(0, 2) !== branch.stateCode) {
      ctx.addIssue({
        code: 'custom',
        message: `This GSTIN is registered in ${stateByCode(branch.gstin.slice(0, 2))?.name}, not the branch's state`,
        path: ['gstin'],
      });
    }
  });
export type BranchInput = z.infer<typeof branchInputSchema>;

export const modeSettingInputSchema = z.object({
  mode: z.enum(TRANSPORT_MODES),
  enabled: z.boolean(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{1,6}$/, 'Use 1 to 6 letters or digits'),
  gstRateBps: z.coerce.number().int().min(0).max(2800),
  vehicleLabel: z.string().trim().min(1).max(40),
  /** Services Accounting Code for the GST summary; confirm with the CA. */
  sacCode: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z
      .string()
      .trim()
      .regex(/^[0-9]{4,8}$/, 'SAC is 4 to 8 digits, e.g. 9965')
      .nullable(),
  ),
});
export type ModeSettingInput = z.infer<typeof modeSettingInputSchema>;

const optionalPaise = z.preprocess((v) => (v === '' ? null : v), paise.nullable().optional());

export const chargeTypeInputSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(60),
    defaultAmountPaise: optionalPaise,
    sortOrder: z.coerce.number().int().min(0).max(999).default(100),
    isActive: z.boolean().default(true),
    /** Formula charges (docs/PLAN.md 9d): rupees from the bilty's fields, e.g. 5 * packages. */
    formula: optionalText(300),
    /** Added to a bilty by itself, always or when the condition holds. */
    autoApply: z.boolean().default(false),
    applyWhen: optionalText(300),
    minAmountPaise: optionalPaise,
    maxAmountPaise: optionalPaise,
    allowOverride: z.boolean().default(true),
  })
  .superRefine((c, ctx) => {
    for (const key of ['formula', 'applyWhen'] as const) {
      const src = c[key];
      if (!src) continue;
      const problem = formulaProblem(src, CHARGE_FORMULA_NAMES);
      if (problem) ctx.addIssue({ code: 'custom', path: [key], message: problem });
    }
    if (c.applyWhen && !c.autoApply) {
      ctx.addIssue({
        code: 'custom',
        path: ['applyWhen'],
        message: 'A condition is used only when the charge is added by itself',
      });
    }
    if (c.autoApply && !c.formula && !c.defaultAmountPaise) {
      ctx.addIssue({
        code: 'custom',
        path: ['defaultAmountPaise'],
        message: 'Give an amount or a formula for a charge added by itself',
      });
    }
    if (
      c.minAmountPaise != null &&
      c.maxAmountPaise != null &&
      c.minAmountPaise > c.maxAmountPaise
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['maxAmountPaise'],
        message: 'The maximum is below the minimum',
      });
    }
  });
export type ChargeTypeInput = z.infer<typeof chargeTypeInputSchema>;

/* ---------- Parties (address book) ---------- */

export const partyInputSchema = z
  .object({
    /** Custom fields set up by the company (docs/PLAN.md 9d). */
    customFields: customValuesSchema,
    name: z.string().trim().min(1, 'Name is required').max(150),
    address: optionalText(400),
    city: optionalText(80),
    gstin: optionalGstin,
    mobile: z.preprocess(blankToUndefined, phone.optional()),
    email: z.preprocess(
      blankToUndefined,
      z.string().trim().toLowerCase().pipe(z.email()).optional(),
    ),
    isCreditCustomer: z.boolean().default(false),
    creditCycle: z.preprocess(blankToUndefined, z.enum(CREDIT_CYCLES).optional()),
    /**
     * Most a credit customer may owe on TBB bilties; a bilty beyond it waits for a manager's
     * approval (decision 0059). Empty means no limit.
     */
    creditLimitPaise: z.preprocess(
      (v) => (v === '' ? null : v),
      z.number().int().min(0).max(100_000_000_00).nullable().optional(),
    ),
    notes: optionalText(1000),
  })
  .superRefine((party, ctx) => {
    if (party.isCreditCustomer && !party.creditCycle) {
      ctx.addIssue({
        code: 'custom',
        message: 'Choose how often this credit customer is billed',
        path: ['creditCycle'],
      });
    }
  });
export type PartyInput = z.infer<typeof partyInputSchema>;

/** Party details as written on one bilty. Saved to the address book automatically. */
export const biltyPartySchema = z.object({
  partyId: nullableId(),
  name: z.string().trim().min(1, 'Name is required').max(150),
  address: optionalText(400),
  gstin: optionalGstin,
  mobile: z.preprocess(blankToUndefined, phone.optional()),
});
export type BiltyPartyInput = z.infer<typeof biltyPartySchema>;

/* ---------- Bilty ---------- */

export const biltyChargeSchema = z.object({
  chargeTypeId: nullableId(),
  name: z.string().trim().min(1).max(60),
  amountPaise: paise.refine((v) => v > 0, 'Amount must be more than 0'),
  note: optionalText(200),
  /** A worked-out amount the person booking changed (formula charges that allow it). */
  overridden: z.boolean().optional(),
});

/** One line of goods on a bilty: what it is, how packed, how many, its HSN code. */
export const biltyGoodsLineSchema = z.object({
  description: z.string().trim().min(1, 'Describe the goods').max(120),
  packing: optionalText(80),
  packages: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().int().min(1).max(100_000).optional(),
  ),
  weightGrams: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.number().int().min(1).max(1_000_000_000).optional(),
  ),
  hsnCode: z.preprocess(
    blankToUndefined,
    z
      .string()
      .trim()
      .regex(/^\d{4,8}$/, 'HSN code is 4 to 8 digits')
      .optional(),
  ),
});
export type BiltyGoodsLineInput = z.infer<typeof biltyGoodsLineSchema>;

export const biltyInputSchema = z
  .object({
    branchId: z.uuid('Choose a branch'),
    /** Custom fields set up by the company (docs/PLAN.md 9d). */
    customFields: customValuesSchema,
    mode: z.enum(TRANSPORT_MODES),
    biltyDate: z.iso.date(),
    /** Rail: stations. */
    originStationId: nullableId(),
    destinationStationId: nullableId(),
    /** Road and air: cities as text. For rail these are taken from the stations. */
    originCity: optionalText(80),
    destinationCity: optionalText(80),
    vehicleNumber: optionalText(40),

    consignor: biltyPartySchema,
    consignee: biltyPartySchema,
    deliveryAddress: optionalText(400),

    invoiceNumber: optionalText(60),
    invoiceDate: z.preprocess(blankToUndefined, z.iso.date().optional()),
    declaredValuePaise: z.preprocess((v) => (v === '' ? null : v), paise.nullable().optional()),
    ewayBillNumber: z.preprocess(
      blankToUndefined,
      z
        .string()
        .trim()
        .regex(/^\d{12}$/, 'E-way bill number is 12 digits')
        .optional(),
    ),

    packages: z.coerce.number().int().min(1, 'At least 1 package').max(100_000),
    packing: optionalText(80),
    contents: optionalText(200),
    /** Several kinds of goods, each with its HSN code (docs/PLAN.md 5.11). */
    goods: z.array(biltyGoodsLineSchema).max(30).default([]),
    actualWeightGrams: z.number().int().min(1, 'Enter the weight').max(1_000_000_000),
    chargeableWeightGrams: z.number().int().min(1).max(1_000_000_000),

    rateBasis: z.enum(RATE_BASES),
    /** Per kg: for rail the API always uses the rate master; for road and air ops enter it. */
    ratePerKgPaise: z.preprocess((v) => (v === '' ? null : v), paise.nullable().optional()),
    fixedAmountPaise: z.preprocess((v) => (v === '' ? null : v), paise.nullable().optional()),

    charges: z.array(biltyChargeSchema).max(20).default([]),

    paymentType: z.enum(PAYMENT_TYPES),
    billTo: z.preprocess(blankToUndefined, z.enum(PARTY_ROLES).optional()),
    advancePaise: paise.default(0),

    deliveryType: z.enum(DELIVERY_TYPES),
    riskType: z.enum(RISK_TYPES),
    insuranceCompany: optionalText(100),
    insurancePolicyNumber: optionalText(60),
    insurancePolicyDate: z.preprocess(blankToUndefined, z.iso.date().optional()),
    insuredAmountPaise: z.preprocess((v) => (v === '' ? null : v), paise.nullable().optional()),

    remarks: optionalText(500),
    /** Print every copy without amounts ("As agreed"). */
    hideAmounts: z.boolean().default(false),
    /** Made from this quotation route: its agreed rate is used (docs/PLAN.md 5.11). */
    quotationLineId: nullableId(),
    /** Booked from this requirement (decision 0036); it becomes Booked with the bilty. */
    requirementId: nullableId(),
  })
  .superRefine((b, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', message, path: [path] });
    if (b.mode === 'RAIL') {
      if (!b.originStationId) issue('originStationId', 'Choose the From station');
      if (!b.destinationStationId) issue('destinationStationId', 'Choose the To station');
      if (b.originStationId && b.originStationId === b.destinationStationId) {
        issue('destinationStationId', 'From and To must be different stations');
      }
    } else {
      if (!b.originCity) issue('originCity', 'Enter the From city');
      if (!b.destinationCity) issue('destinationCity', 'Enter the To city');
    }
    if (b.chargeableWeightGrams < b.actualWeightGrams) {
      issue('chargeableWeightGrams', 'Chargeable weight cannot be less than the actual weight');
    }
    if (b.rateBasis === 'FIXED' && !b.fixedAmountPaise) {
      issue('fixedAmountPaise', 'Enter the fixed amount');
    }
    if (b.rateBasis === 'PER_KG' && b.mode !== 'RAIL' && b.ratePerKgPaise == null) {
      issue('ratePerKgPaise', 'Enter the rate per kg');
    }
    if (b.paymentType === 'TBB' && !b.billTo) issue('billTo', 'Choose who is billed');
    if (b.riskType === 'INSURED' && !b.insuranceCompany) {
      issue('insuranceCompany', 'Enter the insurance company');
    }
    const counted = b.goods.filter((g) => g.packages != null);
    if (counted.length === b.goods.length && counted.length > 0) {
      const total = counted.reduce((s, g) => s + (g.packages ?? 0), 0);
      if (total !== b.packages) {
        issue(
          'goods',
          `The goods lines add up to ${total} packages, but the bilty says ${b.packages}`,
        );
      }
    }
  });
export type BiltyInput = z.infer<typeof biltyInputSchema>;

export const biltyCancelSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason for cancelling').max(300),
});

/* ---------- Totals ---------- */

export interface BiltyTotalsInput {
  freightPaise: number;
  chargesPaise: number[];
  advancePaise: number;
  gstRateBps: number;
  supplierStateCode: string;
  originStateCode: string;
  billedPartyGstin?: string | null;
  /** Round the grand total to the nearest rupee (a company setting). */
  roundOff?: boolean;
}

export interface BiltyTotals extends GstResult {
  freightPaise: number;
  chargesTotalPaise: number;
  /** Freight + charges: the GST taxable value. */
  subtotalPaise: number;
  /** Added to reach a whole rupee; can be negative. 0 when round-off is off. */
  roundOffPaise: number;
  grandTotalPaise: number;
  advancePaise: number;
  balancePaise: number;
}

/** Freight + charges = subtotal; + GST (+ round-off) = grand total; − advance = balance. */
export function calculateBiltyTotals(input: BiltyTotalsInput): BiltyTotals {
  const chargesTotalPaise = input.chargesPaise.reduce((sum, amount) => sum + amount, 0);
  const subtotalPaise = input.freightPaise + chargesTotalPaise;
  const gst = calculateGst({
    taxablePaise: subtotalPaise,
    gstRateBps: input.gstRateBps,
    supplierStateCode: input.supplierStateCode,
    originStateCode: input.originStateCode,
    billedPartyGstin: input.billedPartyGstin,
  });
  const exact = subtotalPaise + gst.totalTaxPaise;
  // Half a rupee or more rounds up.
  const roundOffPaise = input.roundOff ? Math.floor((exact + 50) / 100) * 100 - exact : 0;
  const grandTotalPaise = exact + roundOffPaise;
  if (input.advancePaise > grandTotalPaise) {
    throw new Error('Advance cannot be more than the grand total');
  }
  return {
    ...gst,
    freightPaise: input.freightPaise,
    chargesTotalPaise,
    subtotalPaise,
    roundOffPaise,
    grandTotalPaise,
    advancePaise: input.advancePaise,
    balancePaise: grandTotalPaise - input.advancePaise,
  };
}

/* ---------- Demurrage ---------- */

export const DEMURRAGE_UNITS = ['HOUR', 'DAY'] as const;
export type DemurrageUnit = (typeof DEMURRAGE_UNITS)[number];

/**
 * Waiting charge: a rate per hour or per started day, after the free time, between reporting
 * and loading. Returns the amount and how much time was charged.
 */
export function calculateDemurrage(input: {
  ratePaise: number;
  unit: DemurrageUnit;
  freeHours: number;
  reportedAt: string;
  loadedAt: string;
}): { amountPaise: number; units: number; waitedHours: number } {
  const waitedMs = Date.parse(input.loadedAt) - Date.parse(input.reportedAt);
  if (!Number.isFinite(waitedMs) || waitedMs <= 0)
    return { amountPaise: 0, units: 0, waitedHours: 0 };
  const waitedHours = waitedMs / 3_600_000;
  const chargeable = Math.max(0, waitedHours - input.freeHours);
  const units = input.unit === 'DAY' ? Math.ceil(chargeable / 24) : Math.ceil(chargeable);
  return {
    amountPaise: units * input.ratePaise,
    units,
    waitedHours: Math.round(waitedHours * 10) / 10,
  };
}

/* ---------- Shapes returned by the API ---------- */

export interface CompanyProfileDto
  extends Omit<CompanyProfileInput, 'printCopies' | 'loadingChargeTypes' | 'hideAmountsOnCopies'> {
  tenantId: string;
  printCopies: string[];
  loadingChargeTypes: string[];
  hideAmountsOnCopies: string[];
  /** Short-lived links to the uploaded logo and letterhead, or null (Settings → Company). */
  logoUrl: string | null;
  letterheadUrl: string | null;
}

export interface BranchDto {
  id: string;
  code: string;
  name: string;
  address: string | null;
  city: string;
  stateCode: string;
  gstin: string | null;
  phone: string | null;
  isActive: boolean;
}

export interface ModeSettingDto extends ModeSettingInput {}

export interface ChargeTypeDto {
  id: string;
  name: string;
  defaultAmountPaise: number | null;
  sortOrder: number;
  isActive: boolean;
  formula: string | null;
  autoApply: boolean;
  applyWhen: string | null;
  minAmountPaise: number | null;
  maxAmountPaise: number | null;
  allowOverride: boolean;
}

export interface PartyDto {
  customFields: StoredCustomValues;
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  gstin: string | null;
  mobile: string | null;
  email: string | null;
  isCreditCustomer: boolean;
  creditCycle: CreditCycle | null;
  creditLimitPaise: number | null;
  notes: string | null;
}

export interface BiltyPartyDto {
  partyId: string | null;
  name: string;
  address: string | null;
  gstin: string | null;
  mobile: string | null;
}

export interface BiltyChargeDto {
  id: string;
  chargeTypeId: string | null;
  name: string;
  amountPaise: number;
  note: string | null;
  /** A worked-out (formula) amount changed by hand. */
  overridden: boolean;
}

export interface BiltyGoodsLineDto {
  description: string;
  packing: string | null;
  packages: number | null;
  weightGrams: number | null;
  hsnCode: string | null;
}

export interface BiltyDto {
  id: string;
  number: string;
  status: ShipmentStatus;
  branch: { id: string; code: string; name: string; gstin: string | null; stateCode: string };
  mode: TransportMode;
  biltyDate: string;
  createdAt: string;
  createdBy: string | null;
  originStation: StationRef | null;
  destinationStation: StationRef | null;
  originCity: string;
  destinationCity: string;
  vehicleNumber: string | null;
  consignor: BiltyPartyDto;
  consignee: BiltyPartyDto;
  deliveryAddress: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  declaredValuePaise: number | null;
  ewayBillNumber: string | null;
  packages: number;
  packing: string | null;
  contents: string | null;
  actualWeightGrams: number;
  chargeableWeightGrams: number;
  rateBasis: RateBasis;
  ratePerKgPaise: number | null;
  minChargePaise: number | null;
  fixedAmountPaise: number | null;
  charges: BiltyChargeDto[];
  goods: BiltyGoodsLineDto[];
  paymentType: PaymentType;
  billTo: PartyRole;
  deliveryType: DeliveryType;
  riskType: RiskType;
  insuranceCompany: string | null;
  insurancePolicyNumber: string | null;
  insurancePolicyDate: string | null;
  insuredAmountPaise: number | null;
  remarks: string | null;
  /** Printed without amounts on every copy. */
  hideAmounts: boolean;
  /** The quotation it was made from, at the agreed rate. */
  quotation: { id: string; number: string; lineId: string | null } | null;
  gstRateBps: number;
  totals: BiltyTotals;
  cancelledAt: string | null;
  cancelReason: string | null;
  /** The load (train) the bilty is on, if any. */
  load: { id: string; number: string } | null;
  /** Sent to a loading hub (docs/PLAN.md 5.5a). */
  hub: BiltyHubInfo | null;
  /** When the e-way bill transport details were updated for the rail movement. */
  ewayUpdatedAt: string | null;
  /** Payments received against this bilty (not cancelled). */
  collectedPaise: number;
  customFields: StoredCustomValues;
  /** Balance still to be collected. */
  outstandingPaise: number;
  /** Net of active credit (−) and debit (+) notes; the outstanding amount includes it. */
  notesPaise: number;
  delivery: DeliveryInfo;
  warnings: string[];
}

export interface BiltyListItem {
  id: string;
  number: string;
  status: ShipmentStatus;
  mode: TransportMode;
  biltyDate: string;
  originCity: string;
  destinationCity: string;
  originCode: string | null;
  destinationCode: string | null;
  consignorName: string;
  consigneeName: string;
  packages: number;
  chargeableWeightGrams: number;
  paymentType: PaymentType;
  grandTotalPaise: number;
}

/** A bilty as an agent sees it: only from or to one of their stations. */
export interface AgentBiltyItem extends BiltyListItem {
  /** Leaves from one of the agent's stations. */
  isOutgoing: boolean;
  /** Arrives at one of the agent's stations. Both are true when the agent works both ends. */
  isIncoming: boolean;
  vehicleNumber: string | null;
  consigneeMobile: string | null;
  consignorMobile: string | null;
  balancePaise: number;
  deliveryType: DeliveryType;
}

export interface AgentAreaSummary {
  agent: { id: string; name: string };
  stations: { id: string; code: string; name: string }[];
  bilties: AgentBiltyItem[];
}
