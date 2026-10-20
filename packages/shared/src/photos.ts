import { z } from 'zod';

/** Photos on bilties and loads (docs/PLAN.md 5.10, decision 0018). */

export const PHOTO_CATEGORIES = [
  'PARCEL',
  'PACKING',
  'LOADING',
  'ARRIVAL',
  'DAMAGE',
  'POD',
  'OTHER',
] as const;
export type PhotoCategory = (typeof PHOTO_CATEGORIES)[number];
export const PHOTO_CATEGORY_LABELS: Record<PhotoCategory, string> = {
  PARCEL: 'Parcel',
  PACKING: 'Packing',
  LOADING: 'Loading',
  ARRIVAL: 'Arrival',
  DAMAGE: 'Damage',
  POD: 'Proof of delivery',
  OTHER: 'Other',
};

/** Images only: what browsers save after shrinking a photo, plus PNG for screenshots. */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
/** Photos are shrunk in the browser to this many pixels on the long side before upload. */
export const PHOTO_MAX_PIXELS = 1600;

function blank(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}

export const photoMetaSchema = z.object({
  category: z.enum(PHOTO_CATEGORIES),
  caption: z.preprocess(blank, z.string().trim().max(200).optional()),
  width: z.preprocess(blank, z.coerce.number().int().min(1).max(20_000).optional()),
  height: z.preprocess(blank, z.coerce.number().int().min(1).max(20_000).optional()),
});
export type PhotoMeta = z.infer<typeof photoMetaSchema>;

export const photoRemoveSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason').max(300),
});

/** The file's own bytes say what it is; the name and the browser's type are not trusted. */
export function sniffImageType(bytes: Uint8Array): (typeof PHOTO_TYPES)[number] | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)
  ) {
    return 'image/png';
  }
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

export interface PhotoDto {
  id: string;
  /** A short-lived link to the image. */
  url: string;
  category: PhotoCategory;
  caption: string | null;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  bilty: { id: string; number: string } | null;
  load: { id: string; number: string } | null;
  takenById: string | null;
  takenByName: string | null;
  createdAt: string;
  removedAt: string | null;
  removedReason: string | null;
}

/** On shared links: no names of staff, only what the receiver needs. */
export interface PublicPhotoDto {
  id: string;
  url: string;
  category: PhotoCategory;
  caption: string | null;
  createdAt: string;
}
