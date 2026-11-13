import { z } from 'zod';
import { gstinProblem } from './gst';
import { indianMobile } from './notifications';

/** Quick bilty (decision 0033): the counter types the consignor's mobile or GSTIN. */
export const quickLookupSchema = z.object({
  q: z.string().trim().min(1, 'Type the consignor’s mobile number or GSTIN').max(30),
});
export type QuickLookupInput = z.infer<typeof quickLookupSchema>;

export type QuickLookupKey = { kind: 'MOBILE'; value: string } | { kind: 'GSTIN'; value: string };

/** What was typed, as a 10-digit mobile or a valid GSTIN, or null if it is neither. */
export function quickLookupKey(q: string): QuickLookupKey | null {
  const mobile = indianMobile(q);
  if (mobile) return { kind: 'MOBILE', value: mobile };
  const gstin = q.replace(/\s/g, '').toUpperCase();
  if (gstin.length === 15 && !gstinProblem(gstin)) return { kind: 'GSTIN', value: gstin };
  return null;
}

/** The consignor's last booking, which the new bilty starts from. */
export interface QuickLookupDto {
  lastBilty: {
    id: string;
    number: string;
    biltyDate: string;
    consignorName: string;
    consigneeName: string;
    route: string;
  } | null;
}
