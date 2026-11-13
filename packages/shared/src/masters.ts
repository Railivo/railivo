import { z } from 'zod';
import { customValuesSchema, type StoredCustomValues } from './custom-fields';
import { kgToGrams } from './freight';

/** Empty strings from forms become undefined, so optional fields stay truly optional. */
function optionalText(max: number) {
  return z.preprocess(
    (value) =>
      value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value,
    z.string().trim().max(max).optional(),
  );
}

function optionalNullable<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === '' ? null : value), schema.nullable().optional());
}

/** Indian Railways station codes: 1–8 letters, e.g. R (Raipur), RJT, MAJN, KCVL. */
export const stationCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{1,8}$/, 'Station code must be 1 to 8 letters');

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9][0-9 -]{6,18}$/, 'Enter a valid phone number');

export const stationInputSchema = z.object({
  /** Custom fields set up by the company (docs/PLAN.md 9d). */
  customFields: customValuesSchema,
  code: stationCodeSchema,
  name: z.string().trim().min(1, 'Name is required').max(100),
  cityName: z.string().trim().min(1, 'City is required').max(100),
  state: optionalText(60),
  isActive: z.boolean().default(true),
  /** Delivery here needs the receiver's name and mobile (docs/PLAN.md 5.6). */
  podRequired: z.boolean().default(false),
});
export type StationInput = z.infer<typeof stationInputSchema>;

export const agentInputSchema = z.object({
  /** Custom fields set up by the company (docs/PLAN.md 9d). */
  customFields: customValuesSchema,
  name: z.string().trim().min(1, 'Name is required').max(120),
  contactName: optionalText(120),
  phone: phoneSchema,
  altPhone: z.preprocess(
    (value) =>
      value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value,
    phoneSchema.optional(),
  ),
  email: z.preprocess(
    (value) =>
      value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value,
    z.string().trim().toLowerCase().pipe(z.email()).optional(),
  ),
  notes: optionalText(2000),
  isActive: z.boolean().default(true),
  stationIds: z.array(z.uuid()).max(500).default([]),
});
export type AgentInput = z.infer<typeof agentInputSchema>;

export const LEASEHOLDER_SOURCES = ['IREPS', 'CONTACT', 'WHATSAPP', 'AGENT', 'OTHER'] as const;
export type LeaseholderSource = (typeof LEASEHOLDER_SOURCES)[number];
export const LEASEHOLDER_SOURCE_LABELS: Record<LeaseholderSource, string> = {
  IREPS: 'IREPS portal',
  CONTACT: 'Existing contact',
  WHATSAPP: 'WhatsApp group',
  AGENT: 'Through an agent',
  OTHER: 'Other',
};

export const leaseholderInputSchema = z.object({
  /** Custom fields set up by the company (docs/PLAN.md 9d). */
  customFields: customValuesSchema,
  name: z.string().trim().min(1, 'Name is required').max(120),
  contactName: optionalText(120),
  phone: z.preprocess(
    (value) =>
      value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value,
    phoneSchema.optional(),
  ),
  email: z.preprocess(
    (value) =>
      value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value,
    z.string().trim().toLowerCase().pipe(z.email()).optional(),
  ),
  source: z.enum(LEASEHOLDER_SOURCES),
  viaAgentId: optionalNullable(z.uuid()),
  notes: optionalText(2000),
  isActive: z.boolean().default(true),
});
export type LeaseholderInput = z.infer<typeof leaseholderInputSchema>;

export const leaseInputSchema = z
  .object({
    leaseholderId: z.uuid(),
    trainNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[0-9A-Z]{3,6}$/, 'Train number must be 3 to 6 letters or digits'),
    trainName: optionalText(120),
    fromStationId: optionalNullable(z.uuid()),
    toStationId: optionalNullable(z.uuid()),
    /** e.g. SLR, VP (parcel van), AGC. */
    compartment: optionalText(40),
    capacityKg: optionalNullable(z.coerce.number().int().positive().max(1_000_000)),
    leaseAmountPaise: optionalNullable(z.coerce.number().int().min(0)),
    validFrom: optionalNullable(z.iso.date()),
    validTo: optionalNullable(z.iso.date()),
    notes: optionalText(2000),
  })
  .refine((lease) => !lease.validFrom || !lease.validTo || lease.validTo >= lease.validFrom, {
    message: 'Valid to must be on or after valid from',
    path: ['validTo'],
  });
export type LeaseInput = z.infer<typeof leaseInputSchema>;

const MAX_RATE_PAISE = 1_000_000; // ₹10,000 per kg: guards against typos.

export const rateInputSchema = z
  .object({
    originStationId: z.uuid(),
    destinationStationId: z.uuid(),
    ratePerKgPaise: z.coerce.number().int().min(0).max(MAX_RATE_PAISE),
    costPerKgPaise: optionalNullable(z.coerce.number().int().min(0).max(MAX_RATE_PAISE)),
    minChargePaise: optionalNullable(z.coerce.number().int().min(0).max(100_000_000)),
    isActive: z.boolean().default(true),
  })
  .refine((rate) => rate.originStationId !== rate.destinationStationId, {
    message: 'From and To must be different stations',
    path: ['destinationStationId'],
  });
export type RateInput = z.infer<typeof rateInputSchema>;

export const rateQuoteQuerySchema = z.object({
  from: stationCodeSchema,
  to: stationCodeSchema,
  /** Weight in kg as typed, e.g. "12.5"; converted to grams. */
  weightKg: z
    .string()
    .trim()
    .transform((value, ctx) => {
      try {
        const grams = kgToGrams(value);
        if (grams > 0) return grams;
      } catch {
        // Reported below.
      }
      ctx.addIssue({ code: 'custom', message: 'Enter a weight in kg greater than 0' });
      return z.NEVER;
    }),
});
export type RateQuoteQuery = z.infer<typeof rateQuoteQuerySchema>;

export const rateImportSchema = z.object({
  text: z.string().min(1, 'Paste the rate chart first').max(500_000),
});
export type RateImportInput = z.infer<typeof rateImportSchema>;

/* ---------- Shapes returned by the API ---------- */

export interface StationRef {
  id: string;
  code: string;
  name: string;
  city: string;
}

export interface StationDto extends StationRef {
  customFields: StoredCustomValues;
  cityId: string;
  state: string | null;
  isActive: boolean;
  podRequired: boolean;
  agentCount: number;
}

export interface AgentDto {
  customFields: StoredCustomValues;
  id: string;
  name: string;
  contactName: string | null;
  phone: string;
  altPhone: string | null;
  email: string | null;
  notes: string | null;
  isActive: boolean;
  stations: StationRef[];
}

export interface LeaseDto {
  id: string;
  leaseholderId: string;
  trainNumber: string;
  trainName: string | null;
  fromStation: StationRef | null;
  toStation: StationRef | null;
  compartment: string | null;
  capacityKg: number | null;
  leaseAmountPaise: number | null;
  validFrom: string | null;
  validTo: string | null;
  notes: string | null;
}

export interface LeaseholderDto {
  customFields: StoredCustomValues;
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  source: LeaseholderSource;
  viaAgent: { id: string; name: string } | null;
  notes: string | null;
  isActive: boolean;
  leases: LeaseDto[];
}

export interface RateDto {
  id: string;
  origin: StationRef;
  destination: StationRef;
  ratePerKgPaise: number;
  costPerKgPaise: number | null;
  minChargePaise: number | null;
  isActive: boolean;
  updatedAt: string;
}

export interface RateQuote {
  origin: StationRef;
  destination: StationRef;
  weightGrams: number;
  /** Null when no active rate exists for this station pair. */
  rate: Pick<RateDto, 'id' | 'ratePerKgPaise' | 'minChargePaise'> | null;
  freight: {
    chargeableKg: number;
    weightChargePaise: number;
    freightPaise: number;
    minChargeApplied: boolean;
  } | null;
  originAgents: { id: string; name: string; phone: string }[];
  destinationAgents: { id: string; name: string; phone: string }[];
  /** Has an active rate and an active agent at both stations (docs/PLAN.md section 7). */
  bookable: boolean;
  problems: string[];
}

export interface RateImportPreview {
  newStations: { code: string; name: string; city: string }[];
  newRates: number;
  changedRates: { origin: string; destination: string; fromPaise: number; toPaise: number }[];
  unchangedRates: number;
  skipped: { lineNumber: number; text: string; reason: string }[];
  warnings: string[];
}

/** One day of a lease: weight booked on loads using it that day (decision 0032). */
export interface LeaseCalendarDay {
  date: string;
  bookedGrams: number;
  loads: number;
  /** Outside the lease's valid dates. */
  outside: boolean;
}

export interface LeaseCalendarRow {
  lease: LeaseDto;
  leaseholder: { id: string; name: string };
  days: LeaseCalendarDay[];
}

/** Lease space by day: what is booked on each lease against its capacity. */
export interface LeaseCalendarDto {
  from: string;
  days: string[];
  rows: LeaseCalendarRow[];
}

/** Share of a lease's capacity a day's bookings use, or null when capacity isn't known. */
export function leaseUsePercent(bookedGrams: number, capacityKg: number | null): number | null {
  if (!capacityKg || capacityKg <= 0) return null;
  return Math.round((bookedGrams / (capacityKg * 1000)) * 100);
}
