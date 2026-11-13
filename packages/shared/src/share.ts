import { z } from 'zod';
import type { BiltyDto, BranchDto, CompanyProfileDto } from './bilty';
import type { CustomFieldDto } from './custom-fields';
import type { LoadDto, LoadStatus } from './loads';
import type { PublicPhotoDto } from './photos';
import type { PrintLayoutsDto } from './print-layouts';
import type { QuotationDto } from './quotations';
import type { RequirementSheetDto } from './requirements';

/** Private, expiring links to a bilty or a load (docs/PLAN.md 5.11). */

/** LEASE_LOAD: a load's sheet for its leaseholder, without customers or freight (decision 0035). */
export const SHARE_KINDS = ['BILTY', 'LOAD', 'QUOTATION', 'LEASE_LOAD', 'REQUIREMENT'] as const;
export type ShareKind = (typeof SHARE_KINDS)[number];

export const SHARE_DAYS = [7, 30, 90] as const;

export const shareLinkInputSchema = z.object({
  kind: z.enum(SHARE_KINDS),
  id: z.uuid(),
  /** How long the link works. */
  days: z.coerce
    .number()
    .refine((d) => (SHARE_DAYS as readonly number[]).includes(d), 'Choose 7, 30 or 90 days')
    .default(30),
});
export type ShareLinkInput = z.infer<typeof shareLinkInputSchema>;

export interface ShareLinkDto {
  id: string;
  kind: ShareKind;
  entityId: string;
  /** Only returned when the link is made; it is never stored. */
  token?: string;
  createdByName: string | null;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  viewCount: number;
  lastViewedAt: string | null;
}

/** What someone opening a shared link sees: the printable documents, nothing else. */
export interface PublicShareDto {
  kind: ShareKind;
  expiresAt: string;
  company: CompanyProfileDto;
  branches: BranchDto[];
  /** How the company's bilty and manifest print (Settings → Print designer). */
  printLayouts: PrintLayoutsDto;
  /** Custom fields marked "show on print". */
  printFields: CustomFieldDto[];
  load: LoadDto | null;
  bilties: BiltyDto[];
  quotation: QuotationDto | null;
  /** The bilty's photos, or the load's own photos (e.g. of the loaded goods). */
  photos: PublicPhotoDto[];
  /** For a leaseholder: what they need to load and carry it, and nothing about customers. */
  leaseSheet: LeaseSheetDto | null;
  /** For the leaseholder or agent a requirement is assigned to (decision 0036). */
  requirementSheet: RequirementSheetDto | null;
}

/**
 * A load as its leaseholder sees it (decision 0035): train, space and paperwork, and each
 * bilty's packages and weight. No consignor, consignee, freight or To Pay: the customers stay
 * the operator's.
 */
export interface LeaseSheetDto {
  number: string;
  status: LoadStatus;
  leaseholderName: string;
  from: string;
  to: string;
  trainNumber: string | null;
  trainName: string | null;
  departureDate: string | null;
  compartment: string | null;
  pwbNumber: string | null;
  mrNumber: string | null;
  mrAmountPaise: number | null;
  totals: { bilties: number; packages: number; chargeableWeightGrams: number };
  rows: {
    number: string;
    to: string;
    packages: number;
    chargeableWeightGrams: number;
    packing: string | null;
    contents: string | null;
  }[];
}

/** "9876543210" or "+91 98765 43210" → "919876543210" for a WhatsApp link; null if unusable. */
export function whatsappNumber(mobile: string | null | undefined): string | null {
  const digits = (mobile ?? '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return null;
}
