import { z } from 'zod';
import type { PermissionArea } from './permissions';
import { sniffImageType } from './photos';

/**
 * KYC and other documents on customers, agents and leaseholders (docs/PLAN.md 5.11), and the
 * company's logo and letterhead. Files are private (decision 0018).
 */

export const DOCUMENT_OWNERS = ['PARTY', 'AGENT', 'LEASEHOLDER'] as const;
export type DocumentOwner = (typeof DOCUMENT_OWNERS)[number];
/** Who may see or add documents follows the record they belong to. */
export const DOCUMENT_OWNER_AREAS: Record<DocumentOwner, PermissionArea> = {
  PARTY: 'parties',
  AGENT: 'masters',
  LEASEHOLDER: 'masters',
};

export const DOCUMENT_KINDS = [
  'PAN',
  'GST_CERTIFICATE',
  'ID_PROOF',
  'AGREEMENT',
  'CANCELLED_CHEQUE',
  'OTHER',
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  PAN: 'PAN card',
  GST_CERTIFICATE: 'GST certificate',
  ID_PROOF: 'ID proof (masked Aadhaar, licence…)',
  AGREEMENT: 'Agreement / contract',
  CANCELLED_CHEQUE: 'Cancelled cheque',
  OTHER: 'Other',
};

export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
export const LOGO_MAX_BYTES = 3 * 1024 * 1024;

function blank(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}

export const documentMetaSchema = z.object({
  ownerType: z.enum(DOCUMENT_OWNERS),
  ownerId: z.uuid(),
  kind: z.enum(DOCUMENT_KINDS),
  /** e.g. the PAN or GSTIN on the document. */
  number: z.preprocess(blank, z.string().trim().max(40).optional()),
  note: z.preprocess(blank, z.string().trim().max(200).optional()),
});
export type DocumentMeta = z.infer<typeof documentMetaSchema>;

export const documentRemoveSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason').max(300),
});

/** Images or PDF, judged by the file's own bytes. */
export function sniffDocumentType(bytes: Uint8Array): string | null {
  const image = sniffImageType(bytes);
  if (image) return image;
  const head = String.fromCharCode(...bytes.slice(0, 5));
  return head === '%PDF-' ? 'application/pdf' : null;
}

export interface DocumentDto {
  id: string;
  ownerType: DocumentOwner;
  ownerId: string;
  kind: DocumentKind;
  number: string | null;
  note: string | null;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  /** A short-lived link to open the file. */
  url: string;
  uploadedById: string | null;
  uploadedByName: string | null;
  createdAt: string;
}

export const LOGO_KINDS = ['logo', 'letterhead'] as const;
export type LogoKind = (typeof LOGO_KINDS)[number];
