import { z } from 'zod';
import type { StationRef } from './masters';
import type { ShipmentStatus } from './statuses';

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
    originStationId: z.uuid('Choose the station the train is loaded at'),
    destinationStationId: optionalId(),
    trainNumber: z.preprocess(blank, trainNumberSchema.optional()),
    trainName: optionalText(120),
    departureDate: z.preprocess(blank, z.iso.date().optional()),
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
    notes: optionalText(1000),
  })
  .refine((l) => !l.destinationStationId || l.destinationStationId !== l.originStationId, {
    message: 'Destination must be different from the loading station',
    path: ['destinationStationId'],
  });
export type LoadInput = z.infer<typeof loadInputSchema>;

export const loadBiltiesSchema = z.object({
  biltyIds: z.array(z.uuid()).min(1, 'Choose at least one bilty').max(500),
});

export const markLoadedSchema = z.object({
  /** Who confirmed the loading, e.g. "Leaseholder Mr Shah by phone" or "Agent Ravi". */
  reportedBy: z.string().trim().min(2, 'Say who confirmed the loading').max(120),
  note: optionalText(500),
});

export const statusNoteSchema = z.object({ note: optionalText(500) });

export const receiveSchema = z.object({
  /** Bilties received at destination; leave out to receive every arrived bilty on the load. */
  biltyIds: z.array(z.uuid()).max(500).optional(),
  note: optionalText(500),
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
}

export interface LoadDto {
  id: string;
  number: string;
  status: LoadStatus;
  branch: { id: string; code: string };
  originStation: StationRef;
  destinationStation: StationRef | null;
  trainNumber: string | null;
  trainName: string | null;
  departureDate: string | null;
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

export interface OpsTasks {
  /** Loaded, but the train number hasn't been entered yet: the first job after loading. */
  needsTrainNumber: LoadListItem[];
  /** Bilties on moving loads whose e-way bill still needs its transport details updated. */
  ewayPending: {
    id: string;
    number: string;
    loadId: string;
    loadNumber: string;
    ewayBillNumber: string;
  }[];
  /** Bilties issued over a day ago and not yet on a load. */
  waitingForLoad: { id: string; number: string; biltyDate: string; destination: string }[];
  /** Loads still being prepared for over a day. */
  staleOpenLoads: LoadListItem[];
  /** Arrived at destination but not yet received by the agent. */
  arrivedNotReceived: { id: string; number: string; destination: string; arrivedAt: string }[];
}

export interface PublicTracking {
  number: string;
  from: string;
  to: string;
  status: ShipmentStatus;
  trainNumber: string | null;
  packages: number;
  biltyDate: string;
  timeline: { status: ShipmentStatus; at: string }[];
  company: { name: string; phone: string | null };
}
