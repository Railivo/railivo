import { z } from 'zod';
import { RATE_BASES, type RateBasis, TRANSPORT_MODES, type TransportMode } from './bilty';
import type { StationRef } from './masters';

/** Quotations to customers, which become bilties at the agreed rate (docs/PLAN.md 5.11). */

export const QUOTATION_STATUSES = ['DRAFT', 'SENT', 'ACCEPTED', 'DECLINED'] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];
/** What a quotation shows as: a sent or draft quote past its date has expired. */
export type QuotationState = QuotationStatus | 'EXPIRED';
export const QUOTATION_STATE_LABELS: Record<QuotationState, string> = {
  DRAFT: 'Draft',
  SENT: 'Sent',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
  EXPIRED: 'Expired',
};

function blank(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}
const optionalText = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());
const optionalId = () => z.preprocess((v) => (v === '' ? null : v), z.uuid().nullable().optional());
const optionalPaise = () =>
  z.preprocess(
    (v) => (v === '' ? null : v),
    z.number().int().min(0).max(100_000_000_00).nullable().optional(),
  );

export const quotationLineSchema = z.object({
  /** Rail: stations. Road and air: cities. */
  originStationId: optionalId(),
  destinationStationId: optionalId(),
  originCity: optionalText(80),
  destinationCity: optionalText(80),
  rateBasis: z.enum(RATE_BASES),
  ratePerKgPaise: optionalPaise(),
  minChargePaise: optionalPaise(),
  fixedAmountPaise: optionalPaise(),
  /** e.g. "Hardware, about 500 kg a week". */
  description: optionalText(200),
});
export type QuotationLineInput = z.infer<typeof quotationLineSchema>;

export const quotationInputSchema = z
  .object({
    branchId: z.uuid('Choose a branch'),
    mode: z.enum(TRANSPORT_MODES),
    /** A saved customer, or just the name and contact of someone new. */
    partyId: optionalId(),
    customerName: z.string().trim().min(1, 'Enter the customer name').max(150),
    customerMobile: optionalText(20),
    customerEmail: z.preprocess(blank, z.string().trim().toLowerCase().pipe(z.email()).optional()),
    customerAddress: optionalText(400),
    quoteDate: z.iso.date(),
    validUntil: z.iso.date('Enter how long the rates are valid'),
    lines: z.array(quotationLineSchema).min(1, 'Add at least one route').max(30),
    notes: optionalText(1000),
  })
  .superRefine((q, ctx) => {
    if (q.validUntil < q.quoteDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['validUntil'],
        message: 'Valid until is before the quote date',
      });
    }
    q.lines.forEach((l, i) => {
      const issue = (key: string, message: string) =>
        ctx.addIssue({ code: 'custom', path: ['lines', i, key], message });
      if (q.mode === 'RAIL') {
        if (!l.originStationId) issue('originStationId', 'Choose the From station');
        if (!l.destinationStationId) issue('destinationStationId', 'Choose the To station');
        if (l.originStationId && l.originStationId === l.destinationStationId) {
          issue('destinationStationId', 'From and To must be different');
        }
      } else {
        if (!l.originCity) issue('originCity', 'Enter the From city');
        if (!l.destinationCity) issue('destinationCity', 'Enter the To city');
      }
      if (l.rateBasis === 'PER_KG' && !l.ratePerKgPaise)
        issue('ratePerKgPaise', 'Enter the rate per kg');
      if (l.rateBasis === 'FIXED' && !l.fixedAmountPaise)
        issue('fixedAmountPaise', 'Enter the amount');
    });
  });
export type QuotationInput = z.infer<typeof quotationInputSchema>;

export const quotationStatusSchema = z.object({ status: z.enum(['SENT', 'ACCEPTED', 'DECLINED']) });

export interface QuotationLineDto {
  id: string;
  originStation: StationRef | null;
  destinationStation: StationRef | null;
  originCity: string;
  destinationCity: string;
  rateBasis: RateBasis;
  ratePerKgPaise: number | null;
  minChargePaise: number | null;
  fixedAmountPaise: number | null;
  description: string | null;
  /** The rate master's rate for this route now, for comparison (rail per kg only). */
  masterRatePerKgPaise: number | null;
}

export interface QuotationDto {
  id: string;
  number: string;
  status: QuotationStatus;
  state: QuotationState;
  branch: { id: string; code: string };
  mode: TransportMode;
  partyId: string | null;
  customerName: string;
  customerMobile: string | null;
  customerEmail: string | null;
  customerAddress: string | null;
  quoteDate: string;
  validUntil: string;
  notes: string | null;
  lines: QuotationLineDto[];
  createdByName: string | null;
  createdAt: string;
  /** Bilties made from this quotation. */
  biltyCount: number;
}

export interface QuotationListItem {
  id: string;
  number: string;
  state: QuotationState;
  customerName: string;
  mode: TransportMode;
  quoteDate: string;
  validUntil: string;
  routes: string;
  biltyCount: number;
}

export function quotationState(
  status: QuotationStatus,
  validUntil: string,
  today: string,
): QuotationState {
  if ((status === 'DRAFT' || status === 'SENT') && validUntil < today) return 'EXPIRED';
  return status;
}

/**
 * A customer's agreed rate for a route: the newest accepted quotation still valid on the date
 * (docs/decisions/0030-customer-rate-cards.md). The bilty form applies it by itself.
 */
export interface AgreedRateDto {
  lineId: string;
  number: string;
  branchId: string;
  mode: TransportMode;
  rateBasis: RateBasis;
  originStationId: string | null;
  destinationStationId: string | null;
  originCity: string;
  destinationCity: string;
  ratePerKgPaise: number | null;
  minChargePaise: number | null;
  fixedAmountPaise: number | null;
  validUntil: string;
}
