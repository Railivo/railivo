import { z } from 'zod';
import { TRANSPORT_MODES, type TransportMode } from './bilty';
import type { StationRef } from './masters';
import { indianMobile } from './notifications';

/**
 * Requirements (decision 0036): every request to move goods reaches the office first, from the
 * counter, the phone, the website or a partner. The office assigns it to a leaseholder or agent,
 * and it ends as a bilty, or is declined.
 */

export const REQUIREMENT_SOURCES = [
  'WALK_IN',
  'PHONE',
  'WHATSAPP',
  'WEBSITE',
  'PORTAL',
  'PARTNER',
] as const;
export type RequirementSource = (typeof REQUIREMENT_SOURCES)[number];
export const REQUIREMENT_SOURCE_LABELS: Record<RequirementSource, string> = {
  WALK_IN: 'At the counter',
  PHONE: 'Phone call',
  WHATSAPP: 'WhatsApp',
  WEBSITE: 'Website',
  PORTAL: 'Customer portal',
  PARTNER: 'Partner',
};

export const REQUIREMENT_STATUSES = ['NEW', 'ASSIGNED', 'BOOKED', 'DECLINED'] as const;
export type RequirementStatus = (typeof REQUIREMENT_STATUSES)[number];
export const REQUIREMENT_STATUS_LABELS: Record<RequirementStatus, string> = {
  NEW: 'New',
  ASSIGNED: 'Assigned',
  BOOKED: 'Booked',
  DECLINED: 'Declined',
};

/** The only moves a requirement can make. Booked is final; a declined one can be reopened. */
export const REQUIREMENT_TRANSITIONS: Record<RequirementStatus, readonly RequirementStatus[]> = {
  NEW: ['ASSIGNED', 'BOOKED', 'DECLINED'],
  ASSIGNED: ['ASSIGNED', 'NEW', 'BOOKED', 'DECLINED'],
  BOOKED: [],
  DECLINED: ['NEW'],
};

export function canMoveRequirement(from: RequirementStatus, to: RequirementStatus): boolean {
  return REQUIREMENT_TRANSITIONS[from].includes(to);
}

export const REQUIREMENT_ASSIGNEE_TYPES = ['LEASEHOLDER', 'AGENT'] as const;
export type RequirementAssigneeType = (typeof REQUIREMENT_ASSIGNEE_TYPES)[number];
export const REQUIREMENT_ASSIGNEE_LABELS: Record<RequirementAssigneeType, string> = {
  LEASEHOLDER: 'Leaseholder',
  AGENT: 'Agent',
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
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date');
const mobile = z
  .string()
  .trim()
  .refine((v) => indianMobile(v) !== null, 'Enter a 10-digit mobile number');
const pincode = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode');
const declaredValue = z.coerce.number().int().min(0).max(100_000_000_00);

export const requirementInputSchema = z
  .object({
    source: z.enum(REQUIREMENT_SOURCES).default('WALK_IN'),
    /** The office that handles it; empty until someone routes it. */
    branchId: optionalId(),
    mode: z.enum(TRANSPORT_MODES).default('RAIL'),
    originStationId: optionalId(),
    destinationStationId: optionalId(),
    originCity: optionalText(80),
    destinationCity: optionalText(80),
    /** The customer from the address book, when they are one (decision 0050). */
    partyId: optionalId(),
    customerName: z.string().trim().min(1, 'Enter the customer’s name').max(120),
    customerMobile: z.preprocess(blank, mobile.optional()),
    customerEmail: z.preprocess(blank, z.email('Enter a valid email').optional()),
    packages: z.preprocess(blank, z.coerce.number().int().min(1).max(100_000).optional()),
    /** Rough weight the customer gave, in grams. */
    weightGrams: z.preprocess(blank, z.coerce.number().int().min(1).max(1_000_000_000).optional()),
    goods: optionalText(200),
    pickup: z.boolean().default(false),
    pickupAddress: optionalText(300),
    pickupPincode: z.preprocess(blank, pincode.optional()),
    receiverName: optionalText(120),
    receiverMobile: z.preprocess(blank, mobile.optional()),
    /** What the goods are worth, in paise, as the customer says. */
    declaredValuePaise: z.preprocess(blank, declaredValue.optional()),
    wantedBy: z.preprocess(blank, isoDate.optional()),
    notes: optionalText(1000),
  })
  .superRefine((r, ctx) => {
    if (!r.originStationId && !r.originCity) {
      ctx.addIssue({ code: 'custom', path: ['originStationId'], message: 'Where from?' });
    }
    if (!r.destinationStationId && !r.destinationCity) {
      ctx.addIssue({ code: 'custom', path: ['destinationStationId'], message: 'Where to?' });
    }
    if (r.pickup && !r.pickupAddress) {
      ctx.addIssue({ code: 'custom', path: ['pickupAddress'], message: 'Where to pick up from?' });
    }
    if (!r.customerMobile && !r.customerEmail) {
      ctx.addIssue({
        code: 'custom',
        path: ['customerMobile'],
        message: 'A mobile or email, so the office can reach them',
      });
    }
  });
export type RequirementInput = z.infer<typeof requirementInputSchema>;

export const requirementAssignSchema = z.object({
  assigneeType: z.enum(REQUIREMENT_ASSIGNEE_TYPES),
  assigneeId: z.uuid('Choose who takes it'),
  /** Off: the assignee sees the goods and route only; on: also the customer’s name and number. */
  shareContact: z.boolean().default(false),
  note: optionalText(500),
});
export type RequirementAssignInput = z.infer<typeof requirementAssignSchema>;

export const requirementDeclineSchema = z.object({
  reason: z.string().trim().min(3, 'Say why, for the record').max(300),
});
export type RequirementDeclineInput = z.infer<typeof requirementDeclineSchema>;

export interface RequirementDto {
  id: string;
  number: string;
  source: RequirementSource;
  status: RequirementStatus;
  branch: { id: string; code: string } | null;
  mode: TransportMode;
  originStation: StationRef | null;
  destinationStation: StationRef | null;
  originCity: string | null;
  destinationCity: string | null;
  /** e.g. "RJT → HWH" or "Rajkot → Kolkata". */
  route: string;
  customerName: string;
  customerMobile: string | null;
  customerEmail: string | null;
  /** The customer record, when it came from their portal login (decision 0039). */
  partyId: string | null;
  packages: number | null;
  weightGrams: number | null;
  goods: string | null;
  pickup: boolean;
  pickupAddress: string | null;
  pickupPincode: string | null;
  receiverName: string | null;
  receiverMobile: string | null;
  declaredValuePaise: number | null;
  wantedBy: string | null;
  notes: string | null;
  assignee: {
    type: RequirementAssigneeType;
    id: string;
    name: string;
    mobile: string | null;
  } | null;
  assignedAt: string | null;
  assignedByName: string | null;
  shareContact: boolean;
  assignNote: string | null;
  /** The assignee's answer from their login (decision 0042). */
  assigneeResponse: 'ACCEPTED' | null;
  respondedAt: string | null;
  /** Their note, or why the last assignee gave it back. */
  responseNote: string | null;
  declineReason: string | null;
  bilty: { id: string; number: string } | null;
  bookedAt: string | null;
  createdByName: string | null;
  createdAt: string;
}

/** What an assignee sees through their link: the customer only when the office chose to share. */
export interface RequirementSheetDto {
  id: string;
  number: string;
  /** The assignee has said yes (decision 0042). */
  accepted: boolean;
  status: RequirementStatus;
  mode: TransportMode;
  route: string;
  from: string;
  to: string;
  packages: number | null;
  weightGrams: number | null;
  goods: string | null;
  pickup: boolean;
  wantedBy: string | null;
  assigneeName: string;
  note: string | null;
  customer: { name: string; mobile: string | null; pickupAddress: string | null } | null;
}

/* ---------- Online booking (decision 0037) ---------- */

/**
 * A booking request from the public website. It becomes a requirement for the office: nobody
 * outside the office sees it until it is assigned.
 */
/** What any booking request says about the shipment, from the website or the portal. */
const shipmentRequestFields = {
  originStationId: z.uuid('Choose where from'),
  destinationStationId: z.uuid('Choose where to'),
  packages: z.coerce.number().int().min(1, 'At least 1 package').max(10_000),
  weightGrams: z.coerce.number().int().min(1, 'Enter the weight').max(100_000_000),
  goods: z.string().trim().min(2, 'Say what the goods are').max(200),
  declaredValuePaise: z.preprocess(blank, declaredValue.optional()),
  pickup: z.boolean().default(false),
  pickupAddress: optionalText(300),
  pickupPincode: z.preprocess(blank, pincode.optional()),
  wantedBy: z.preprocess(blank, isoDate.optional()),
  receiverName: z.string().trim().min(2, 'Enter who receives it').max(120),
  receiverMobile: z.preprocess(blank, mobile.optional()),
  notes: optionalText(500),
  /** The customer confirms the goods aren't on the prohibited list. */
  acceptTerms: z.literal(true, 'Please confirm the goods are allowed'),
};

function checkShipmentRequest(
  b: {
    originStationId: string;
    destinationStationId: string;
    pickup: boolean;
    pickupAddress?: string;
    pickupPincode?: string;
  },
  ctx: z.RefinementCtx,
) {
  if (b.originStationId === b.destinationStationId) {
    ctx.addIssue({
      code: 'custom',
      path: ['destinationStationId'],
      message: 'Choose a different station',
    });
  }
  if (b.pickup && !b.pickupAddress) {
    ctx.addIssue({ code: 'custom', path: ['pickupAddress'], message: 'Where to pick up from?' });
  }
  if (b.pickup && !b.pickupPincode) {
    ctx.addIssue({ code: 'custom', path: ['pickupPincode'], message: 'Pickup pincode' });
  }
}

export const publicBookingSchema = z
  .object({
    ...shipmentRequestFields,
    name: z.string().trim().min(2, 'Enter your name').max(120),
    mobile,
    email: z.preprocess(blank, z.email('Enter a valid email').optional()),
    /** Left empty by people; filled by bots that fill every field. */
    website: z.string().max(0).optional(),
  })
  .superRefine(checkShipmentRequest);
export type PublicBookingInput = z.infer<typeof publicBookingSchema>;

/** From a signed-in customer (decision 0039): who is sending is known from the login. */
export const portalBookingSchema = z
  .object(shipmentRequestFields)
  .superRefine(checkShipmentRequest);
export type PortalBookingInput = z.infer<typeof portalBookingSchema>;

/** A customer's own request, as their portal shows it. */
export interface PortalRequestDto {
  id: string;
  number: string;
  route: string;
  createdAt: string;
  wantedBy: string | null;
  packages: number | null;
  weightGrams: number | null;
  goods: string | null;
  status: RequirementStatus;
  message: string;
  biltyId: string | null;
  biltyNumber: string | null;
}

export const publicQuoteSchema = z.object({
  originStationId: z.uuid(),
  destinationStationId: z.uuid(),
  weightGrams: z.coerce.number().int().min(1).max(100_000_000),
});
export type PublicQuoteInput = z.infer<typeof publicQuoteSchema>;

/** An estimate from the rate master; the office confirms the price. Null when no rate is set. */
export interface PublicQuoteDto {
  estimate: {
    chargeableKg: number;
    freightPaise: number;
    minChargeApplied: boolean;
  } | null;
}

export interface PublicBookingDto {
  number: string;
}

export const requestStatusQuerySchema = z.object({
  number: z.string().trim().toUpperCase().min(5).max(40),
  mobile,
});

/** What a customer sees about their request: never names, prices or who it is with. */
export interface PublicRequestStatusDto {
  number: string;
  route: string;
  status: RequirementStatus;
  /** Plain words for the customer. */
  message: string;
  /** Once booked: the bilty number, to track the parcel. */
  biltyNumber: string | null;
}

export function publicRequestMessage(status: RequirementStatus): string {
  switch (status) {
    case 'NEW':
      return 'We have your request. Our team will call you shortly to confirm the price and pickup.';
    case 'ASSIGNED':
      return 'Our team is arranging space and pickup for your goods.';
    case 'BOOKED':
      return 'Booked. Track your parcel with the bilty number.';
    case 'DECLINED':
      return 'We could not take this request. Our team will have called you; reply to us for another date or route.';
  }
}

/** A leaseholder's answer to work given to them (decision 0042). */
export const workResponseSchema = z
  .object({
    accept: z.boolean(),
    note: optionalText(300),
  })
  .refine((r) => r.accept || (r.note?.length ?? 0) >= 3, {
    path: ['note'],
    message: 'Say why, so the office can give it to someone else',
  });
export type WorkResponseInput = z.infer<typeof workResponseSchema>;

/** One step in a requirement's history, in plain words (decision 0048). */
export interface RequirementHistoryEntry {
  at: string;
  /** Who did it: a person, "Website", or the leaseholder or agent who answered. */
  who: string;
  what: string;
}
