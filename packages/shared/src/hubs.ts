import { z } from 'zod';
import type { StationRef } from './masters';
import type { ShipmentStatus } from './statuses';

/** Loading through a hub, e.g. Ahmedabad (docs/PLAN.md section 5.5a). */

function blank(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}
function optionalText(max: number) {
  return z.preprocess(blank, z.string().trim().max(max).optional());
}
function optionalId() {
  return z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional());
}

/** How the train space for a load was booked. */
export const LOAD_BOOKING_TYPES = ['LEASE', 'RAILWAY'] as const;
export type LoadBookingType = (typeof LOAD_BOOKING_TYPES)[number];
export const LOAD_BOOKING_TYPE_LABELS: Record<LoadBookingType, string> = {
  LEASE: 'Lease (leaseholder)',
  RAILWAY: 'Railway booking',
};

export const hubInputSchema = z.object({
  name: z.string().trim().min(2, 'Give the hub a name, e.g. Ahmedabad').max(60),
  /** The office whose load numbers are used for loads made at the hub. */
  branchId: z.uuid('Choose the branch that runs this hub'),
  stationIds: z.array(z.uuid()).min(1, 'Choose at least one station the hub loads from').max(10),
  /** Loading agents working the hub. */
  agentIds: z.array(z.uuid()).max(10).default([]),
  notes: optionalText(500),
  isActive: z.boolean().default(true),
});
export type HubInput = z.infer<typeof hubInputSchema>;

export interface HubDto {
  id: string;
  name: string;
  branch: { id: string; code: string };
  stations: StationRef[];
  agents: { id: string; name: string; phone: string }[];
  notes: string | null;
  isActive: boolean;
  /** Bilties on the way to the hub and waiting at it. */
  onTheWay: number;
  atHub: number;
}

/* ---------- Dispatches ---------- */

export const DISPATCH_STATUSES = ['SENT', 'RECEIVED', 'CLOSED', 'CANCELLED'] as const;
export type DispatchStatus = (typeof DISPATCH_STATUSES)[number];
export const DISPATCH_STATUS_LABELS: Record<DispatchStatus, string> = {
  SENT: 'On the way',
  RECEIVED: 'At the hub',
  CLOSED: 'All loaded',
  CANCELLED: 'Cancelled',
};

const mobile = z.preprocess(
  blank,
  z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, ''))
    .refine((v) => /^(\+91)?[6-9]\d{9}$/.test(v), 'Enter a 10-digit mobile number')
    .optional(),
);

const dispatchDetails = {
  /** The loading agent who will receive it; blank if not decided. */
  agentId: optionalId(),
  sentOn: z.iso.date('Enter the date it was sent'),
  vehicleNumber: z.preprocess(blank, z.string().trim().toUpperCase().max(20).optional()),
  transporter: optionalText(80),
  driverMobile: mobile,
  notes: optionalText(500),
};

export const dispatchInputSchema = z.object({
  branchId: z.uuid('Choose a branch'),
  hubId: z.uuid('Choose the hub'),
  ...dispatchDetails,
  biltyIds: z.array(z.uuid()).min(1, 'Choose at least one bilty').max(300),
});
export type DispatchInput = z.infer<typeof dispatchInputSchema>;

export const dispatchUpdateSchema = z.object(dispatchDetails);
export type DispatchUpdate = z.infer<typeof dispatchUpdateSchema>;

export const dispatchBiltiesSchema = z.object({
  biltyIds: z.array(z.uuid()).min(1, 'Choose at least one bilty').max(300),
});

export const hubReceiveSchema = z.object({
  /** Bilties that arrived; leave out to receive everything still on the way. */
  biltyIds: z.array(z.uuid()).max(300).optional(),
  note: optionalText(500),
});

/** A load made at the hub from bilties waiting there (agent area or office). */
export const hubLoadSchema = z.object({
  hubId: z.uuid(),
  originStationId: z.uuid('Choose the station the train is loaded at'),
  destinationStationId: optionalId(),
  trainNumber: z.preprocess(
    blank,
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[0-9A-Z]{3,6}$/, 'Train number is 3 to 6 letters or digits, e.g. 22957')
      .optional(),
  ),
  bookingType: z.enum(LOAD_BOOKING_TYPES).default('LEASE'),
  leaseholderId: optionalId(),
  pwbNumber: optionalText(40),
  notes: optionalText(500),
  biltyIds: z.array(z.uuid()).min(1, 'Choose the bilties going on this train').max(300),
});
export type HubLoadInput = z.infer<typeof hubLoadSchema>;

export interface DispatchItemDto {
  biltyId: string;
  number: string;
  status: ShipmentStatus;
  originCode: string | null;
  destination: string;
  destinationCode: string | null;
  consignorName: string;
  consigneeName: string;
  packages: number;
  chargeableWeightGrams: number;
  receivedAt: string | null;
  receivedByName: string | null;
  load: { id: string; number: string; trainNumber: string | null } | null;
}

export interface DispatchDto {
  id: string;
  number: string;
  status: DispatchStatus;
  branch: { id: string; code: string };
  hub: { id: string; name: string; stations: StationRef[] };
  agent: { id: string; name: string; phone: string } | null;
  sentOn: string;
  vehicleNumber: string | null;
  transporter: string | null;
  driverMobile: string | null;
  notes: string | null;
  createdAt: string;
  closedAt: string | null;
  cancelledAt: string | null;
  items: DispatchItemDto[];
  totals: {
    bilties: number;
    packages: number;
    chargeableWeightGrams: number;
    received: number;
    loaded: number;
  };
}

export interface DispatchListItem {
  id: string;
  number: string;
  status: DispatchStatus;
  hubName: string;
  agentName: string | null;
  sentOn: string;
  vehicleNumber: string | null;
  bilties: number;
  received: number;
  loaded: number;
  packages: number;
  chargeableWeightGrams: number;
}

/** A bilty that can be sent to a hub. */
export interface DispatchableBilty {
  id: string;
  number: string;
  biltyDate: string;
  originCode: string | null;
  destination: string;
  destinationCode: string | null;
  consigneeName: string;
  packages: number;
  chargeableWeightGrams: number;
}

/** Where a bilty is while it goes through a hub, for its page. */
export interface BiltyHubInfo {
  dispatchId: string;
  dispatchNumber: string;
  hubName: string;
  sentOn: string;
  /** When the hub confirmed it; null while on the way. */
  receivedAt: string | null;
}

/** Recomputes a dispatch's status from its bilties. */
export function dispatchStatusFor(
  items: { received: boolean; loaded: boolean }[],
): Exclude<DispatchStatus, 'CANCELLED'> {
  if (items.length > 0 && items.every((i) => i.loaded)) return 'CLOSED';
  if (items.some((i) => i.received)) return 'RECEIVED';
  return 'SENT';
}
