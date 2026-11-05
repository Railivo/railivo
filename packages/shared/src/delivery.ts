import { z } from 'zod';
import type { PaymentType } from './bilty';
import type { ShipmentStatus } from './statuses';
import { confirmedSchema } from './workflow';

/** How money reached Naad or the agent (docs/PLAN.md section 5.6). */
export const PAYMENT_MODES = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'OTHER'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];
export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank transfer',
  CHEQUE: 'Cheque',
  OTHER: 'Other',
};

/** Who took the money: the office directly, or the destination agent. */
export const COLLECTED_BY = ['OFFICE', 'AGENT'] as const;
export type CollectedBy = (typeof COLLECTED_BY)[number];
export const COLLECTED_BY_LABELS: Record<CollectedBy, string> = {
  OFFICE: 'Paid to office',
  AGENT: 'Collected by agent',
};

/** Statuses at the destination before delivery, where delivery work happens. */
export const AT_DESTINATION_STATUSES: readonly ShipmentStatus[] = [
  'RECEIVED_AT_DESTINATION',
  'READY_FOR_COLLECTION',
  'OUT_FOR_DELIVERY',
];

function blank(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}
const optionalText = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());
const paise = z.number().int().min(0).max(100_000_000_00);

const mobileSchema = z.preprocess(
  blank,
  z
    .string()
    .trim()
    .regex(/^\+?[0-9][0-9 -]{9,18}$/, 'Enter a 10-digit mobile number')
    .optional(),
);

/** A payment received against a bilty. */
export const collectionInputSchema = z
  .object({
    amountPaise: paise.min(1, 'Enter the amount received'),
    mode: z.enum(PAYMENT_MODES),
    reference: optionalText(80),
    collectedBy: z.enum(COLLECTED_BY),
    /** Office-recorded agent collections: which agent (defaults to the destination's only agent). */
    agentId: z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional()),
    /** Agent collections only: the agent's charge, deducted before they send the rest. */
    serviceChargePaise: paise.default(0),
    /** TDS the customer deducted; it settles the bilty along with the money received. */
    tdsPaise: paise.default(0),
    receivedOn: z.iso.date('Enter the date the money was received'),
    note: optionalText(300),
  })
  .refine((c) => c.collectedBy === 'AGENT' || c.serviceChargePaise === 0, {
    message: 'Only agents deduct a service charge',
    path: ['serviceChargePaise'],
  })
  .refine((c) => c.collectedBy === 'OFFICE' || c.tdsPaise === 0, {
    message: 'TDS is recorded on payments received by the office',
    path: ['tdsPaise'],
  })
  .refine((c) => c.serviceChargePaise <= c.amountPaise, {
    message: 'The service charge cannot be more than the amount collected',
    path: ['serviceChargePaise'],
  });
export type CollectionInput = z.infer<typeof collectionInputSchema>;

/** Getting a received bilty ready: collection at the station, or out with a delivery person. */
export const deliveryStepSchema = z.object({
  step: z.enum(['READY_FOR_COLLECTION', 'OUT_FOR_DELIVERY', 'RECEIVED_AT_DESTINATION']),
  note: optionalText(300),
  /** Workflow checklist ticks (docs/PLAN.md 9d). */
  confirmed: confirmedSchema,
});

export const deliverInputSchema = z.object({
  receiverName: optionalText(120),
  receiverMobile: mobileSchema,
  note: optionalText(500),
  /** Payment taken at delivery, if any. */
  collection: collectionInputSchema.optional(),
  /**
   * Office override (deliveries:FULL): deliver although To Pay is still due, e.g. agreed credit.
   * Needs a note saying why.
   */
  allowBalanceDue: z.boolean().default(false),
  /** Workflow checklist ticks (docs/PLAN.md 9d). */
  confirmed: confirmedSchema,
  /** The delivery code the consignee received (docs/PLAN.md 5.6). */
  otp: z.preprocess(
    (v) => (typeof v === 'string' ? v.replace(/\s/g, '') || undefined : v),
    z
      .string()
      .regex(/^\d{4}$/, 'The delivery code has 4 digits')
      .optional(),
  ),
  /** Office override (deliveries:FULL): deliver without the code. Needs a note saying why. */
  withoutOtp: z.boolean().default(false),
});
export type DeliverInput = z.infer<typeof deliverInputSchema>;

export const cancelReasonSchema = z.object({
  reason: z.string().trim().min(3, 'Say why').max(300),
});

export const remittanceInputSchema = z.object({
  agentId: z.uuid(),
  /** The agent collections this money settles. */
  collectionIds: z.array(z.uuid()).min(1, 'Tick the collections this payment covers').max(1000),
  amountPaise: paise.min(1, 'Enter the amount received'),
  mode: z.enum(PAYMENT_MODES),
  reference: optionalText(80),
  receivedOn: z.iso.date('Enter the date the money was received'),
  note: optionalText(300),
});
export type RemittanceInput = z.infer<typeof remittanceInputSchema>;

/* ---------- Rules ---------- */

/** What is still to be collected on a bilty. */
export function outstandingPaise(bilty: { balancePaise: number; collectedPaise: number }) {
  return Math.max(0, bilty.balancePaise - bilty.collectedPaise);
}

/**
 * Checks a delivery before it is saved and returns the problems, empty if it can go ahead.
 * Shared so the web form can show the same messages before submitting.
 */
export function deliveryProblems(args: {
  status: ShipmentStatus;
  paymentType: PaymentType;
  balancePaise: number;
  collectedPaise: number;
  podRequired: boolean;
  /** Proof-of-delivery photos already on the bilty (docs/PLAN.md 5.10). */
  podPhotos?: number;
  /** Delivery needs the consignee's code (docs/PLAN.md 5.6). */
  otpRequired?: boolean;
  /** deliveries:FULL in the office: may deliver without the code. */
  canSkipOtp?: boolean;
  input: Pick<DeliverInput, 'receiverName' | 'receiverMobile' | 'note' | 'allowBalanceDue'> &
    Partial<Pick<DeliverInput, 'otp' | 'withoutOtp'>> & {
      collection?: Pick<CollectionInput, 'amountPaise'>;
    };
  /** deliveries:FULL, needed to deliver with To Pay still due. */
  canOverride: boolean;
}): { field: string; message: string }[] {
  const problems: { field: string; message: string }[] = [];
  const { input } = args;
  if (!AT_DESTINATION_STATUSES.includes(args.status)) {
    problems.push({
      field: '_',
      message: 'Only bilties received at the destination can be delivered',
    });
  }
  if (args.podRequired) {
    if (!input.receiverName) {
      problems.push({ field: 'receiverName', message: 'This station needs the receiver’s name' });
    }
    if (!input.receiverMobile) {
      problems.push({
        field: 'receiverMobile',
        message: 'This station needs the receiver’s mobile',
      });
    }
    if ((args.podPhotos ?? 0) < 1) {
      problems.push({
        field: 'podPhoto',
        message: 'This station needs a proof-of-delivery photo. Take one before delivering.',
      });
    }
  }
  if (args.otpRequired) {
    if (input.withoutOtp) {
      if (!args.canSkipOtp) {
        problems.push({
          field: 'otp',
          message: 'Only ops or an admin can deliver without the code. Ask the office.',
        });
      } else if (!input.note) {
        problems.push({ field: 'note', message: 'Say why it is delivered without the code' });
      }
    } else if (!input.otp) {
      problems.push({ field: 'otp', message: 'Enter the delivery code the consignee received' });
    }
  }
  const before = outstandingPaise(args);
  const paying = input.collection?.amountPaise ?? 0;
  if (paying > before) {
    problems.push({
      field: 'collection.amountPaise',
      message: 'That is more than what is due on this bilty',
    });
  }
  const after = before - Math.min(paying, before);
  if (args.paymentType === 'TO_PAY' && after > 0) {
    if (!input.allowBalanceDue) {
      problems.push({
        field: 'collection.amountPaise',
        message: 'Collect the To Pay amount before delivering',
      });
    } else if (!args.canOverride) {
      problems.push({
        field: 'allowBalanceDue',
        message: 'Only the office can deliver with To Pay still due',
      });
    } else if (!input.note) {
      problems.push({ field: 'note', message: 'Say why it is delivered with money still due' });
    }
  }
  return problems;
}

/** What an agent owes for a collection: the amount minus their service charge. */
export function agentDuePaise(c: {
  collectedBy: CollectedBy;
  amountPaise: number;
  serviceChargePaise: number;
}) {
  return c.collectedBy === 'AGENT' ? c.amountPaise - c.serviceChargePaise : 0;
}

/**
 * Spreads money from an agent over their collections, oldest first. A full payment settles
 * each one completely; a part payment (allowed with the agentPartPayments permission) leaves
 * the last ones partly or wholly unsettled.
 */
export function allocateRemittance(
  amountPaise: number,
  collections: { id: string; receivedOn: string; remainingPaise: number }[],
): { allocations: { collectionId: string; amountPaise: number }[]; duePaise: number } {
  const ordered = [...collections].sort(
    (x, y) => x.receivedOn.localeCompare(y.receivedOn) || x.id.localeCompare(y.id),
  );
  const duePaise = ordered.reduce((sum, c) => sum + c.remainingPaise, 0);
  const allocations: { collectionId: string; amountPaise: number }[] = [];
  let left = Math.min(amountPaise, duePaise);
  for (const c of ordered) {
    if (left <= 0) break;
    const take = Math.min(left, c.remainingPaise);
    if (take > 0) allocations.push({ collectionId: c.id, amountPaise: take });
    left -= take;
  }
  return { allocations, duePaise };
}

/* ---------- Shapes returned by the API ---------- */

export interface CollectionDto {
  id: string;
  /** Money receipt number; null for payments recorded before receipts were numbered. */
  receiptNumber: string | null;
  /** Received against this bill (the receipt then covers several bilties). */
  invoiceId: string | null;
  biltyId: string;
  biltyNumber: string;
  amountPaise: number;
  mode: PaymentMode;
  reference: string | null;
  collectedBy: CollectedBy;
  agent: { id: string; name: string } | null;
  serviceChargePaise: number;
  /** TDS deducted by the customer. */
  tdsPaise: number;
  agentDuePaise: number;
  /** How much of agentDuePaise remittances have settled so far. */
  remittedPaise: number;
  receivedOn: string;
  note: string | null;
  createdByName: string | null;
  createdAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
}

export interface DeliveryInfo {
  deliveredAt: string | null;
  receiverName: string | null;
  receiverMobile: string | null;
  deliveryNote: string | null;
  /** Delivered by the office with To Pay still due. */
  deliveredWithBalanceDue: boolean;
  /** The destination station needs the receiver's name, mobile and a POD photo. */
  podRequired: boolean;
  /** Proof-of-delivery photos on the bilty. */
  podPhotos: number;
  /** Delivery needs the code sent to the consignee (Settings → Notifications). */
  otpRequired: boolean;
  /** When the current code was sent, if one has been. */
  otpSentAt: string | null;
}

export interface DeliveryListItem {
  id: string;
  number: string;
  status: ShipmentStatus;
  biltyDate: string;
  originCode: string | null;
  destinationCode: string | null;
  destinationCity: string;
  consigneeName: string;
  consigneeMobile: string | null;
  packages: number;
  deliveryType: 'STATION' | 'DOOR';
  paymentType: PaymentType;
  balancePaise: number;
  collectedPaise: number;
  outstandingPaise: number;
  /** When it reached the destination agent. */
  receivedAt: string | null;
  deliveredAt: string | null;
  agentName: string | null;
  /** The destination station needs the receiver's name, mobile and a POD photo. */
  podRequired: boolean;
  /** Proof-of-delivery photos on the bilty. */
  podPhotos: number;
  /** Delivery needs the code sent to the consignee. */
  otpRequired: boolean;
  /** When the current code was sent, if one has been. */
  otpSentAt: string | null;
}

export interface RemittanceDto {
  id: string;
  agent: { id: string; name: string };
  amountPaise: number;
  mode: PaymentMode;
  reference: string | null;
  receivedOn: string;
  note: string | null;
  collections: number;
  createdByName: string | null;
  createdAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
}

export interface AgentBalance {
  agent: { id: string; name: string; phone: string };
  /** Agent collections not cancelled. */
  collectedPaise: number;
  serviceChargePaise: number;
  remittedPaise: number;
  /** Still to be sent: collected − service charges − remitted. */
  outstandingPaise: number;
  /** Oldest collection not yet remitted. */
  oldestUnremittedOn: string | null;
}

export interface AgentStatement {
  balance: AgentBalance;
  /** Agent collections not yet covered by a remittance. */
  unremitted: CollectionDto[];
  remittances: RemittanceDto[];
}
