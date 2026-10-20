import { z } from 'zod';
import type { PaymentType } from './bilty';
import { PAYMENT_MODES, type PaymentMode } from './delivery';

/**
 * GST bills to customers for one or more of their bilties (docs/PLAN.md 5.11): a consolidated bill
 * for a credit (TBB) customer's period, or an invoice for Paid or To Pay bilties on request.
 */

export const INVOICE_STATUSES = ['ISSUED', 'PART_PAID', 'PAID', 'CANCELLED'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  ISSUED: 'Unpaid',
  PART_PAID: 'Part paid',
  PAID: 'Paid',
  CANCELLED: 'Cancelled',
};

function blank(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}
const optionalText = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());
const paise = z.number().int().min(0).max(100_000_000_00);

export const invoiceInputSchema = z
  .object({
    branchId: z.uuid('Choose a branch'),
    partyId: z.uuid('Choose the customer'),
    invoiceDate: z.iso.date('Enter the bill date'),
    periodFrom: z.iso.date(),
    periodTo: z.iso.date(),
    /** Days the customer has to pay; sets the due date. */
    dueInDays: z.coerce.number().int().min(0).max(180).default(15),
    biltyIds: z.array(z.uuid()).min(1, 'Tick the bilties to bill').max(500),
    notes: optionalText(500),
  })
  .refine((i) => i.periodFrom <= i.periodTo, {
    message: 'The period ends before it starts',
    path: ['periodTo'],
  });
export type InvoiceInput = z.infer<typeof invoiceInputSchema>;

export const invoicePaymentSchema = z.object({
  amountPaise: paise.min(1, 'Enter the amount received'),
  /** TDS the customer deducted; settles the bill along with the money. */
  tdsPaise: paise.default(0),
  mode: z.enum(PAYMENT_MODES),
  reference: optionalText(80),
  receivedOn: z.iso.date('Enter the date the money was received'),
  note: optionalText(300),
});
export type InvoicePaymentInput = z.infer<typeof invoicePaymentSchema>;

export const invoiceCancelSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason').max(300),
});

/** A bilty that can go on a bill: not billed yet, and billed to this customer. */
export interface BillableBilty {
  id: string;
  number: string;
  biltyDate: string;
  route: string;
  packages: number;
  paymentType: PaymentType;
  /** The bilty total, with GST. */
  grandTotalPaise: number;
  /** Still to be paid on the bilty. */
  duePaise: number;
}

export interface InvoiceLineDto {
  biltyId: string;
  number: string;
  biltyDate: string;
  route: string;
  consignorName: string;
  consigneeName: string;
  packages: number;
  paymentType: PaymentType;
  chargeableWeightGrams: number;
  /** The bilty's taxable value, tax and total, as stored on it. */
  subtotalPaise: number;
  totalTaxPaise: number;
  grandTotalPaise: number;
  advancePaise: number;
  /** What the bill asks for on this bilty: its balance when billed. */
  billedPaise: number;
  /** Received against it since (money and TDS). */
  collectedPaise: number;
}

export interface InvoiceDto {
  id: string;
  number: string;
  status: InvoiceStatus;
  branch: { id: string; code: string; name: string; gstin: string | null; stateCode: string };
  party: {
    id: string;
    name: string;
    address: string | null;
    gstin: string | null;
    mobile: string | null;
    email: string | null;
  };
  invoiceDate: string;
  dueDate: string;
  periodFrom: string;
  periodTo: string;
  notes: string | null;
  lines: InvoiceLineDto[];
  totals: {
    subtotalPaise: number;
    cgstPaise: number;
    sgstPaise: number;
    utgstPaise: number;
    igstPaise: number;
    totalTaxPaise: number;
    grandTotalPaise: number;
    advancePaise: number;
    billedPaise: number;
    /** Credit (−) and debit (+) notes on its bilties since the bill was made. */
    notesPaise: number;
    receivedPaise: number;
    duePaise: number;
  };
  createdAt: string;
  createdByName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  payments: {
    receiptNumber: string | null;
    receivedOn: string;
    amountPaise: number;
    tdsPaise: number;
    mode: PaymentMode;
    reference: string | null;
    firstCollectionId: string;
  }[];
}

export interface InvoiceListItem {
  id: string;
  number: string;
  status: InvoiceStatus;
  partyName: string;
  invoiceDate: string;
  dueDate: string;
  bilties: number;
  billedPaise: number;
  duePaise: number;
  overdue: boolean;
}

/** The status a bill has from what is billed and received. */
export function invoiceStatusFor(
  billedPaise: number,
  receivedPaise: number,
): Exclude<InvoiceStatus, 'CANCELLED'> {
  // A bill for bilties that were already paid is settled from the start.
  if (billedPaise <= 0) return 'PAID';
  if (receivedPaise <= 0) return 'ISSUED';
  return receivedPaise >= billedPaise ? 'PAID' : 'PART_PAID';
}
