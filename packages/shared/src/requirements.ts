import { z } from 'zod';
import { TRANSPORT_MODES, type TransportMode } from './bilty';
import type { StationRef } from './masters';
import { indianMobile } from './notifications';

/**
 * Requirements (decision 0036): every request to move goods reaches the office first, from the
 * counter, the phone, the website or a partner. The office assigns it to a leaseholder or agent,
 * and it ends as a bilty, or is declined.
 */

export const REQUIREMENT_SOURCES = ['WALK_IN', 'PHONE', 'WHATSAPP', 'WEBSITE', 'PARTNER'] as const;
export type RequirementSource = (typeof REQUIREMENT_SOURCES)[number];
export const REQUIREMENT_SOURCE_LABELS: Record<RequirementSource, string> = {
  WALK_IN: 'At the counter',
  PHONE: 'Phone call',
  WHATSAPP: 'WhatsApp',
  WEBSITE: 'Website',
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
    customerName: z.string().trim().min(1, 'Enter the customer’s name').max(120),
    customerMobile: z.preprocess(
      blank,
      z
        .string()
        .trim()
        .refine((v) => indianMobile(v) !== null, 'Enter a 10-digit mobile number')
        .optional(),
    ),
    customerEmail: z.preprocess(blank, z.email('Enter a valid email').optional()),
    packages: z.preprocess(blank, z.coerce.number().int().min(1).max(100_000).optional()),
    /** Rough weight the customer gave, in grams. */
    weightGrams: z.preprocess(blank, z.coerce.number().int().min(1).max(1_000_000_000).optional()),
    goods: optionalText(200),
    pickup: z.boolean().default(false),
    pickupAddress: optionalText(300),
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
  packages: number | null;
  weightGrams: number | null;
  goods: string | null;
  pickup: boolean;
  pickupAddress: string | null;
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
  declineReason: string | null;
  bilty: { id: string; number: string } | null;
  bookedAt: string | null;
  createdByName: string | null;
  createdAt: string;
}

/** What an assignee sees through their link: the customer only when the office chose to share. */
export interface RequirementSheetDto {
  number: string;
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
