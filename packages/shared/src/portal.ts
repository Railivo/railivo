import { z } from 'zod';
import type { BranchDto, CompanyProfileDto, PaymentType } from './bilty';
import type { InvoiceDto } from './invoices';
import { indianMobile } from './notifications';
import type { RequirementSheetDto } from './requirements';
import type { LeaseSheetDto } from './share';
import type { ShipmentStatus } from './statuses';

/**
 * The customer portal (decision 0038): a business customer's own login, linked to their customer
 * record. They see only bilties where they are the consignor or consignee.
 */

/** The stages a customer thinks in, like a courier's home screen. */
export const PORTAL_STAGES = [
  'BOOKED',
  'IN_TRANSIT',
  'AT_DESTINATION',
  'DELIVERED',
  'ATTENTION',
] as const;
export type PortalStage = (typeof PORTAL_STAGES)[number];
export const PORTAL_STAGE_LABELS: Record<PortalStage, string> = {
  BOOKED: 'Booked',
  IN_TRANSIT: 'On the train',
  AT_DESTINATION: 'At destination',
  DELIVERED: 'Delivered',
  ATTENTION: 'Needs attention',
};

const STAGE_OF: Partial<Record<ShipmentStatus, PortalStage>> = {
  DRAFT: 'BOOKED',
  CONFIRMED: 'BOOKED',
  PICKUP_ASSIGNED: 'BOOKED',
  PICKED_UP: 'BOOKED',
  AWAITING_DROP: 'BOOKED',
  RECEIVED_AT_ORIGIN: 'BOOKED',
  LR_GENERATED: 'BOOKED',
  MANIFESTED: 'BOOKED',
  HANDED_TO_RAIL: 'IN_TRANSIT',
  IN_TRANSIT: 'IN_TRANSIT',
  ARRIVED_AT_DESTINATION: 'AT_DESTINATION',
  RECEIVED_AT_DESTINATION: 'AT_DESTINATION',
  OUT_FOR_DELIVERY: 'AT_DESTINATION',
  READY_FOR_COLLECTION: 'AT_DESTINATION',
  DELIVERED: 'DELIVERED',
};

/** Where a bilty stands for the customer; null for a cancelled one, which they don't see. */
export function portalStage(status: ShipmentStatus): PortalStage | null {
  if (status === 'CANCELLED') return null;
  return STAGE_OF[status] ?? 'ATTENTION';
}

/** The shipment statuses in a stage, for filtering in the database. */
export function statusesInStage(stage: PortalStage): ShipmentStatus[] {
  return (Object.keys(STAGE_OF) as ShipmentStatus[])
    .filter((s) => STAGE_OF[s] === stage)
    .concat(
      stage === 'ATTENTION'
        ? (['ON_HOLD', 'RETURN_TO_ORIGIN', 'RETURNED', 'DAMAGED', 'LOST'] as ShipmentStatus[])
        : [],
    );
}

export interface PortalOverviewDto {
  customerName: string;
  company: { name: string; phone: string | null };
  /** Bilties in each stage; delivered counts the last 30 days. */
  counts: Record<PortalStage, number>;
  /** Requests not yet booked. */
  openRequests: number;
  /** What the customer owes on bilties billed to them. */
  duePaise: number;
}

export interface PortalBiltyRow {
  id: string;
  number: string;
  biltyDate: string;
  route: string;
  /** Sent by them, or sent to them. */
  direction: 'SENT' | 'RECEIVED';
  otherParty: string;
  packages: number;
  chargeableWeightGrams: number;
  status: ShipmentStatus;
  stage: PortalStage;
  paymentType: PaymentType;
  /** Billed to this customer and not yet paid. */
  duePaise: number;
}

export interface PortalBiltyDto extends PortalBiltyRow {
  consignorName: string;
  consigneeName: string;
  contents: string | null;
  grandTotalPaise: number;
  trainNumber: string | null;
  /** Expected at the destination, while still on the way (decision 0058). */
  expectedArrival: string | null;
  timeline: { status: ShipmentStatus; at: string }[];
}

/* ---------- Office: who can log in for a customer ---------- */

export const portalUserInputSchema = z.object({
  name: z.string().trim().min(2, 'Enter their name').max(100),
  email: z.email('Enter a valid email').trim().toLowerCase(),
  phone: z.preprocess(
    (v) => (typeof v === 'string' && !v.trim() ? undefined : v),
    z
      .string()
      .trim()
      .regex(/^\+?[0-9][0-9 -]{6,18}$/, 'Enter a valid phone number')
      .optional(),
  ),
});
export type PortalUserInput = z.infer<typeof portalUserInputSchema>;

export interface PortalUserDto {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  /** Still to set their own password. */
  mustChangePassword: boolean;
  createdAt: string;
}

/** A new login or reset: the temporary password is shown once, never stored in plain text. */
export interface PortalUserCreatedDto {
  user: PortalUserDto;
  temporaryPassword: string;
}

/* ---------- Saved pickup addresses (decision 0040) ---------- */

const blankText = (v: unknown) => (typeof v === 'string' && !v.trim() ? undefined : v);

export const partyAddressInputSchema = z.object({
  label: z.string().trim().min(2, 'Name it, e.g. Rajkot godown').max(60),
  address: z.string().trim().min(5, 'Enter the address').max(300),
  pincode: z
    .string()
    .trim()
    .regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode'),
  contactName: z.preprocess(blankText, z.string().trim().max(100).optional()),
  contactMobile: z.preprocess(
    blankText,
    z
      .string()
      .trim()
      .refine((v) => indianMobile(v) !== null, 'Enter a 10-digit mobile number')
      .optional(),
  ),
});
export type PartyAddressInput = z.infer<typeof partyAddressInputSchema>;

export interface PartyAddressDto {
  id: string;
  label: string;
  address: string;
  pincode: string;
  contactName: string | null;
  contactMobile: string | null;
}

/** How many places a customer can keep. */
export const MAX_PARTY_ADDRESSES = 20;

/* ---------- Leaseholder login (decision 0041) ---------- */

/** What a signed-in leaseholder sees: the work and loads given to them, never other customers. */
export interface LeaseholderAreaDto {
  leaseholderName: string;
  company: { name: string; phone: string | null };
  /** Requests assigned to them now; the customer only where the office chose to share. */
  work: RequirementSheetDto[];
  /** Lease loads from the last 30 days, newest first. */
  loads: LeaseSheetDto[];
  /** MR amounts on their non-cancelled loads this month. */
  mrThisMonthPaise: number;
}

/** An agent's work page (decision 0044): the operator's name for the sheets, and the work. */
export interface AgentWorkDto {
  company: { name: string; phone: string | null };
  work: RequirementSheetDto[];
}

/** One of the customer's bills in their portal (decision 0046), with what the bill prints. */
export interface PortalBillDto {
  invoice: InvoiceDto;
  company: CompanyProfileDto;
  branch: BranchDto | null;
}

/** A past request's details, to book the same again from the portal (decision 0047). */
export interface PortalBookAgainDto {
  originStationId: string | null;
  destinationStationId: string | null;
  packages: number | null;
  weightGrams: number | null;
  goods: string | null;
  declaredValuePaise: number | null;
  pickup: boolean;
  pickupAddress: string | null;
  pickupPincode: string | null;
  receiverName: string | null;
  receiverMobile: string | null;
}
