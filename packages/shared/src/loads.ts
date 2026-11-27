import { z } from 'zod';
import type { PublicClaimDto } from './claims';
import { customValuesSchema, type StoredCustomValues } from './custom-fields';
import { LOAD_BOOKING_TYPES, type LoadBookingType } from './hubs';
import type { StationRef } from './masters';
import type { ShipmentStatus } from './statuses';
import { confirmedSchema } from './workflow';

export const LOAD_STATUSES = ['OPEN', 'LOADED', 'IN_TRANSIT', 'ARRIVED', 'CANCELLED'] as const;
export type LoadStatus = (typeof LOAD_STATUSES)[number];
export const LOAD_STATUS_LABELS: Record<LoadStatus, string> = {
  OPEN: 'Being prepared',
  LOADED: 'Loaded',
  IN_TRANSIT: 'In transit',
  ARRIVED: 'Arrived',
  CANCELLED: 'Cancelled',
};

function blank(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}
function optionalText(max: number) {
  return z.preprocess(blank, z.string().trim().max(max).optional());
}
function optionalId() {
  return z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional());
}

export const trainNumberSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[0-9A-Z]{3,6}$/, 'Train number is 3 to 6 letters or digits, e.g. 22957');

export const loadInputSchema = z
  .object({
    branchId: z.uuid('Choose a branch'),
    /** Custom fields set up by the company (docs/PLAN.md 9d). */
    customFields: customValuesSchema,
    originStationId: z.uuid('Choose the station the train is loaded at'),
    destinationStationId: optionalId(),
    trainNumber: z.preprocess(blank, trainNumberSchema.optional()),
    trainName: optionalText(120),
    departureDate: z.preprocess(blank, z.iso.date().optional()),
    /** When the train should reach the destination; customers see it (decision 0058). */
    expectedArrivalDate: z.preprocess(blank, z.iso.date().optional()),
    /** Lease through a leaseholder, or booked directly with the railway (docs/PLAN.md 5.5a). */
    bookingType: z.enum(LOAD_BOOKING_TYPES).default('LEASE'),
    leaseholderId: optionalId(),
    leaseId: optionalId(),
    originAgentId: optionalId(),
    destinationAgentId: optionalId(),
    pwbNumber: optionalText(40),
    mrNumber: optionalText(40),
    mrAmountPaise: z.preprocess(
      (v) => (v === '' ? null : v),
      z.number().int().min(0).max(100_000_000_00).nullable().optional(),
    ),
    /** Railway freight paid, for railway bookings. */
    railwayFreightPaise: z.preprocess(
      (v) => (v === '' ? null : v),
      z.number().int().min(0).max(100_000_000_00).nullable().optional(),
    ),
    notes: optionalText(1000),
  })
  .refine((l) => !l.destinationStationId || l.destinationStationId !== l.originStationId, {
    message: 'Destination must be different from the loading station',
    path: ['destinationStationId'],
  })
  .refine(
    (l) => !l.expectedArrivalDate || !l.departureDate || l.expectedArrivalDate >= l.departureDate,
    { message: 'Arrival can’t be before departure', path: ['expectedArrivalDate'] },
  );
export type LoadInput = z.infer<typeof loadInputSchema>;

export const loadBiltiesSchema = z.object({
  biltyIds: z.array(z.uuid()).min(1, 'Choose at least one bilty').max(500),
  /** Workflow checklist ticks (docs/PLAN.md 9d). */
  confirmed: confirmedSchema,
});

export const markLoadedSchema = z.object({
  /** Who confirmed the loading, e.g. "Leaseholder Mr Shah by phone" or "Agent Ravi". */
  reportedBy: z.string().trim().min(2, 'Say who confirmed the loading').max(120),
  note: optionalText(500),
  /** Workflow checklist ticks (docs/PLAN.md 9d). */
  confirmed: confirmedSchema,
});

/**
 * A load that missed its train moves to another one (decision 0057). Only before it is in transit;
 * the bilties keep their status, their history records the change and the customers are told.
 */
export const missedTrainSchema = z
  .object({
    trainNumber: trainNumberSchema,
    trainName: optionalText(120),
    departureDate: z.iso.date('Choose the new departure date'),
    /** The new train's expected arrival; left empty, the old estimate is cleared. */
    expectedArrivalDate: z.preprocess(blank, z.iso.date().optional()),
    reason: z.string().trim().min(3, 'Say why the train was missed').max(300),
  })
  .refine((l) => !l.expectedArrivalDate || l.expectedArrivalDate >= l.departureDate, {
    message: 'Arrival can’t be before departure',
    path: ['expectedArrivalDate'],
  });
export type MissedTrainInput = z.infer<typeof missedTrainSchema>;

/** The train is running late: the new expected arrival and why (decision 0058). */
export const trainLateSchema = z.object({
  expectedArrivalDate: z.iso.date('Choose the new expected arrival date'),
  reason: z.string().trim().min(3, 'Say why it is late').max(300),
});
export type TrainLateInput = z.infer<typeof trainLateSchema>;

/** Statuses in which a bilty is still on its way to the destination, so an arrival estimate shows. */
export const ARRIVAL_PENDING_STATUSES: readonly ShipmentStatus[] = [
  'MANIFESTED',
  'HANDED_TO_RAIL',
  'IN_TRANSIT',
];

/** The arrival estimate a customer sees: the load's, only while the bilty is still on its way. */
export function expectedArrivalFor(
  status: ShipmentStatus,
  date: Date | null | undefined,
): string | null {
  return date && ARRIVAL_PENDING_STATUSES.includes(status) ? date.toISOString().slice(0, 10) : null;
}

export const statusNoteSchema = z.object({
  note: optionalText(500),
  /** Workflow checklist ticks (docs/PLAN.md 9d). */
  confirmed: confirmedSchema,
});

export const receiveSchema = z.object({
  /** Bilties received at destination; leave out to receive every arrived bilty on the load. */
  biltyIds: z.array(z.uuid()).max(500).optional(),
  note: optionalText(500),
  /** Workflow checklist ticks (docs/PLAN.md 9d). */
  confirmed: confirmedSchema,
});

export const ewayUpdatedSchema = z.object({ biltyIds: z.array(z.uuid()).min(1).max(500) });

/** Public tracking: bilty number plus the consignor's or consignee's mobile. */
export const trackQuerySchema = z.object({
  number: z.string().trim().toUpperCase().min(3).max(60),
  mobile: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => v.length >= 10, 'Enter the 10-digit mobile number on the bilty'),
});

/** Compares mobile numbers by their last 10 digits, ignoring +91, spaces and dashes. */
export function mobilesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const digits = (v: string) => v.replace(/\D/g, '').slice(-10);
  if (!a || !b) return false;
  const x = digits(a);
  return x.length === 10 && x === digits(b);
}

/* ---------- Shapes returned by the API ---------- */

export interface BiltyEventDto {
  id: string;
  fromStatus: ShipmentStatus | null;
  toStatus: ShipmentStatus;
  note: string | null;
  /** A step that doesn't change the status, e.g. "Sent to Ahmedabad hub". */
  label: string | null;
  source: 'OFFICE' | 'AGENT' | 'SYSTEM';
  actorName: string | null;
  createdAt: string;
}

export interface LoadBiltyRow {
  id: string;
  number: string;
  status: ShipmentStatus;
  destination: string;
  destinationCode: string | null;
  consignorName: string;
  consigneeName: string;
  packages: number;
  chargeableWeightGrams: number;
  paymentType: 'TO_PAY' | 'PAID' | 'TBB';
  balancePaise: number;
  ewayBillNumber: string | null;
  ewayUpdatedAt: string | null;
  /** Came through this hub dispatch. */
  dispatchNumber: string | null;
}

export interface LoadDto {
  customFields: StoredCustomValues;
  id: string;
  number: string;
  status: LoadStatus;
  branch: { id: string; code: string };
  originStation: StationRef;
  destinationStation: StationRef | null;
  trainNumber: string | null;
  trainName: string | null;
  departureDate: string | null;
  expectedArrivalDate: string | null;
  bookingType: LoadBookingType;
  railwayFreightPaise: number | null;
  leaseholder: { id: string; name: string } | null;
  leaseId: string | null;
  originAgent: { id: string; name: string; phone: string } | null;
  destinationAgent: { id: string; name: string; phone: string } | null;
  pwbNumber: string | null;
  mrNumber: string | null;
  mrAmountPaise: number | null;
  loadedReportedBy: string | null;
  loadedAt: string | null;
  departedAt: string | null;
  arrivedAt: string | null;
  notes: string | null;
  createdAt: string;
  bilties: LoadBiltyRow[];
  totals: { bilties: number; packages: number; chargeableWeightGrams: number; toPayPaise: number };
  /** Bilties with an e-way bill whose transport details haven't been updated yet. */
  ewayPending: number;
}

export interface LoadListItem {
  id: string;
  number: string;
  status: LoadStatus;
  originCode: string;
  destinationCode: string | null;
  trainNumber: string | null;
  departureDate: string | null;
  bilties: number;
  packages: number;
  chargeableWeightGrams: number;
  createdAt: string;
}

export interface PublicTracking {
  number: string;
  from: string;
  to: string;
  status: ShipmentStatus;
  trainNumber: string | null;
  /** Expected at the destination, while still on the way (decision 0058). */
  expectedArrival: string | null;
  packages: number;
  biltyDate: string;
  timeline: { status: ShipmentStatus; at: string }[];
  company: { name: string; phone: string | null };
  /** Door or station delivery, for the journey's wording (decision 0062). */
  deliveryType: 'DOOR' | 'STATION';
  /** How it is paid; for To Pay, what is still to be paid on delivery. */
  payment: { type: 'TO_PAY' | 'PAID' | 'TBB'; toPayPaise: number | null };
  /** Complaints raised on this bilty, newest first (decision 0063). */
  claims: PublicClaimDto[];
}
