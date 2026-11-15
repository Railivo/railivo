import { z } from 'zod';
import { calculateGst, type TaxType } from './gst';

/**
 * Credit and debit notes against a bilty (docs/PLAN.md 5.11). A credit note lowers what the
 * billed party owes (overcharged, discount, short delivery); a debit note raises it (undercharged,
 * extra charges after booking). GST is worked out the way the bilty's was, so the note follows the
 * bilty's tax type and place of supply.
 */

export const NOTE_KINDS = ['CREDIT', 'DEBIT'] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];
export const NOTE_KIND_LABELS: Record<NoteKind, string> = {
  CREDIT: 'Credit note',
  DEBIT: 'Debit note',
};
/** The number code: NL/RJT/CN/26-27/0001 or NL/RJT/DN/26-27/0001. */
export const NOTE_KIND_CODES: Record<NoteKind, string> = { CREDIT: 'CN', DEBIT: 'DN' };

export const noteInputSchema = z.object({
  biltyId: z.uuid('Choose the bilty'),
  kind: z.enum(NOTE_KINDS),
  noteDate: z.iso.date('Enter the note date'),
  /** The amount before GST. */
  taxablePaise: z.number().int().min(1, 'Enter the amount').max(100_000_000_00),
  reason: z.string().trim().min(3, 'Give the reason; it is printed on the note').max(300),
});
export type NoteInput = z.infer<typeof noteInputSchema>;

export const noteCancelSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason').max(300),
});

export interface NoteTax {
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  totalPaise: number;
}

/** GST on a note, at the bilty's rate and with its supplier state and place of supply. */
export function calculateNoteTax(input: {
  taxablePaise: number;
  gstRateBps: number;
  supplierStateCode: string;
  placeOfSupply: string;
}): NoteTax {
  const gst = calculateGst({
    taxablePaise: input.taxablePaise,
    gstRateBps: input.gstRateBps,
    supplierStateCode: input.supplierStateCode,
    originStateCode: input.placeOfSupply,
    billedPartyGstin: null,
  });
  return {
    taxablePaise: input.taxablePaise,
    cgstPaise: gst.cgstPaise,
    sgstPaise: gst.sgstPaise,
    utgstPaise: gst.utgstPaise,
    igstPaise: gst.igstPaise,
    totalTaxPaise: gst.totalTaxPaise,
    totalPaise: input.taxablePaise + gst.totalTaxPaise,
  };
}

/**
 * The amount before GST for a note whose total, with GST, should be `totalPaise` (decision 0060).
 * Rounding can make an exact match impossible by a paisa; then the closest total below is used.
 */
export function noteTaxableForTotal(input: {
  totalPaise: number;
  gstRateBps: number;
  supplierStateCode: string;
  placeOfSupply: string;
}): number {
  const guess = Math.round((input.totalPaise * 10_000) / (10_000 + input.gstRateBps));
  let best = 0;
  for (let t = Math.max(1, guess - 3); t <= guess + 3; t++) {
    const total = calculateNoteTax({ ...input, taxablePaise: t }).totalPaise;
    if (total === input.totalPaise) return t;
    if (total < input.totalPaise) best = t;
  }
  return best;
}

/** What a note does to the amount owed on its bilty: down for credit, up for debit. */
export function noteEffectPaise(kind: NoteKind, totalPaise: number) {
  return kind === 'CREDIT' ? -totalPaise : totalPaise;
}

export interface BiltyNoteDto extends NoteTax {
  id: string;
  number: string;
  kind: NoteKind;
  noteDate: string;
  reason: string;
  gstRateBps: number;
  taxType: TaxType;
  placeOfSupply: string;
  bilty: {
    id: string;
    number: string;
    biltyDate: string;
    route: string;
    grandTotalPaise: number;
  };
  invoice: { id: string; number: string } | null;
  branch: { id: string; code: string; gstin: string | null; stateCode: string };
  /** The party the bilty is billed to, who the note is issued to. */
  party: { name: string; address: string | null; gstin: string | null; mobile: string | null };
  createdByName: string | null;
  createdAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
}

export interface NoteListItem {
  id: string;
  number: string;
  kind: NoteKind;
  noteDate: string;
  biltyId: string;
  biltyNumber: string;
  partyName: string;
  reason: string;
  totalPaise: number;
  cancelled: boolean;
}
