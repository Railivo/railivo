import { z } from 'zod';

/**
 * Print designer (docs/PLAN.md 9d, 3F-4b): how a company's bilty and load manifest print. A
 * layout chooses sections and their order, names, what shows, notes and size. What a tax
 * document must carry (GSTIN, numbers, parties, goods with charges and GST) can be moved but
 * never hidden, and amounts always come from the bilty itself.
 */

/* ---------- Bilty ---------- */

export const BILTY_PRINT_SECTIONS = [
  { key: 'numbers', label: 'GSTIN, PAN and bilty number', required: true },
  { key: 'route', label: 'From, to, mode and train', required: false },
  { key: 'parties', label: 'Consignor and consignee', required: true },
  { key: 'invoice', label: 'Invoice, goods value, e-way bill, delivery address', required: false },
  { key: 'goods', label: 'Goods, charges and GST', required: true },
  { key: 'footer', label: 'Bank, terms, payment QR and signature', required: false },
] as const;
export type BiltyPrintSection = (typeof BILTY_PRINT_SECTIONS)[number]['key'];
const BILTY_SECTION_KEYS = BILTY_PRINT_SECTIONS.map((s) => s.key) as [
  BiltyPrintSection,
  ...BiltyPrintSection[],
];

/** Headings a company may call by its own name, with what Railivo prints by default. */
export const BILTY_PRINT_LABELS = {
  lrNumber: 'L.R. No.',
  consignor: "Consignor's M/s",
  consignee: "Consignee's M/s",
  declaredValue: 'Value Rs.',
  copySuffix: 'copy',
  signatory: 'Authorised signatory',
} as const;
export type BiltyPrintLabel = keyof typeof BILTY_PRINT_LABELS;
export const BILTY_PRINT_LABEL_NAMES: Record<BiltyPrintLabel, string> = {
  lrNumber: 'Bilty number heading',
  consignor: 'Consignor heading',
  consignee: 'Consignee heading',
  declaredValue: 'Goods value heading',
  copySuffix: 'After the copy name (e.g. “Consignor copy”)',
  signatory: 'Under the signature',
};

/** Details that can be left off, all on by default. */
export const BILTY_PRINT_OPTIONS = {
  pan: 'PAN',
  bookingTime: 'Booking time next to the date',
  tagline: 'Company tagline',
  risk: "Owner's risk / insured",
  insurance: 'Insurance line',
  remarks: 'Remarks',
  customFields: 'Your own fields marked “show on print”',
  amountInWords: 'Amount in words',
  bank: 'Bank and UPI details',
  terms: 'Terms and conditions',
  jurisdiction: 'Jurisdiction line',
  qr: 'Payment QR for the balance',
  signature: 'Signature box',
} as const;
export type BiltyPrintOption = keyof typeof BILTY_PRINT_OPTIONS;

export const PRINT_FONT_SIZES = ['small', 'normal', 'large'] as const;
export type PrintFontSize = (typeof PRINT_FONT_SIZES)[number];
export const PRINT_FONT_SIZE_LABELS: Record<PrintFontSize, string> = {
  small: 'Small',
  normal: 'Normal',
  large: 'Large',
};

const label = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().trim().max(40).optional(),
);
const note = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().trim().max(500).optional(),
);

export const biltyPrintLayoutSchema = z.object({
  sections: z
    .array(z.object({ key: z.enum(BILTY_SECTION_KEYS), show: z.boolean() }))
    .max(BILTY_PRINT_SECTIONS.length)
    .default([]),
  labels: z
    .object(
      Object.fromEntries(Object.keys(BILTY_PRINT_LABELS).map((k) => [k, label])) as Record<
        BiltyPrintLabel,
        typeof label
      >,
    )
    .partial()
    .default({}),
  /** Details switched off; anything not listed prints. */
  hide: z
    .array(z.enum(Object.keys(BILTY_PRINT_OPTIONS) as [BiltyPrintOption, ...BiltyPrintOption[]]))
    .default([]),
  /** Printed above the footer on every copy, e.g. a notice to customers. */
  note,
  fontSize: z.enum(PRINT_FONT_SIZES).default('normal'),
  /** Two copies share an A4 sheet (half page each), or one copy per sheet. */
  copiesPerPage: z.union([z.literal(1), z.literal(2)]).default(1),
});
export type BiltyPrintLayoutInput = z.infer<typeof biltyPrintLayoutSchema>;

/** A layout ready to print: every section once, in order, required ones shown. */
export interface BiltyPrintLayout {
  sections: { key: BiltyPrintSection; show: boolean }[];
  labels: Record<BiltyPrintLabel, string>;
  hide: BiltyPrintOption[];
  note: string | null;
  fontSize: PrintFontSize;
  copiesPerPage: 1 | 2;
}

export function resolveBiltyPrintLayout(
  input?: Partial<BiltyPrintLayoutInput> | null,
): BiltyPrintLayout {
  const parsed = biltyPrintLayoutSchema.safeParse(input ?? {});
  const l = parsed.success ? parsed.data : biltyPrintLayoutSchema.parse({});
  const seen = new Set<string>();
  const sections: BiltyPrintLayout['sections'] = [];
  for (const s of l.sections) {
    if (seen.has(s.key)) continue;
    seen.add(s.key);
    const required = BILTY_PRINT_SECTIONS.find((d) => d.key === s.key)?.required;
    sections.push({ key: s.key, show: required ? true : s.show });
  }
  for (const d of BILTY_PRINT_SECTIONS)
    if (!seen.has(d.key)) sections.push({ key: d.key, show: true });
  const labels = { ...BILTY_PRINT_LABELS } as Record<BiltyPrintLabel, string>;
  for (const [k, v] of Object.entries(l.labels)) if (v) labels[k as BiltyPrintLabel] = v;
  return {
    sections,
    labels,
    hide: [...new Set(l.hide)],
    note: l.note ?? null,
    fontSize: l.fontSize,
    copiesPerPage: l.copiesPerPage,
  };
}

/* ---------- Load manifest ---------- */

export const MANIFEST_COLUMNS = [
  { key: 'serial', label: '#' },
  { key: 'number', label: 'Bilty no.' },
  { key: 'destination', label: 'To' },
  { key: 'consignor', label: 'Consignor' },
  { key: 'consignee', label: 'Consignee' },
  { key: 'packages', label: 'Pkgs' },
  { key: 'weight', label: 'Weight' },
  { key: 'payment', label: 'Payment' },
  { key: 'ewayBill', label: 'E-way bill' },
  { key: 'dispatch', label: 'Hub dispatch' },
] as const;
export type ManifestColumn = (typeof MANIFEST_COLUMNS)[number]['key'];
const MANIFEST_COLUMN_KEYS = MANIFEST_COLUMNS.map((c) => c.key) as [
  ManifestColumn,
  ...ManifestColumn[],
];
/** Shown unless the company changes it; the hub dispatch column is new, so off at first. */
const MANIFEST_DEFAULT_OFF: ManifestColumn[] = ['dispatch'];

export const MANIFEST_DETAILS = {
  leaseholder: 'Leaseholder',
  pwb: 'PWB / RR number',
  mr: 'MR number',
  loadedAt: 'When loaded',
  toPayTotal: 'To Pay total',
} as const;
export type ManifestDetail = keyof typeof MANIFEST_DETAILS;

export const DEFAULT_MANIFEST_SIGNATURES = [
  'Prepared by',
  'Leaseholder / loader',
  'Received by (destination)',
];

export const manifestPrintLayoutSchema = z.object({
  title: label,
  columns: z
    .array(z.object({ key: z.enum(MANIFEST_COLUMN_KEYS), label, show: z.boolean() }))
    .max(MANIFEST_COLUMNS.length)
    .default([]),
  hide: z
    .array(z.enum(Object.keys(MANIFEST_DETAILS) as [ManifestDetail, ...ManifestDetail[]]))
    .default([]),
  /** Signature boxes along the bottom; none leaves them off. */
  signatures: z.array(z.string().trim().min(1).max(40)).max(4).optional(),
  note,
  fontSize: z.enum(PRINT_FONT_SIZES).default('normal'),
});
export type ManifestPrintLayoutInput = z.infer<typeof manifestPrintLayoutSchema>;

export interface ManifestPrintLayout {
  title: string;
  columns: { key: ManifestColumn; label: string; show: boolean }[];
  hide: ManifestDetail[];
  signatures: string[];
  note: string | null;
  fontSize: PrintFontSize;
}

export function resolveManifestPrintLayout(
  input?: Partial<ManifestPrintLayoutInput> | null,
): ManifestPrintLayout {
  const parsed = manifestPrintLayoutSchema.safeParse(input ?? {});
  const l = parsed.success ? parsed.data : manifestPrintLayoutSchema.parse({});
  const seen = new Set<string>();
  const columns: ManifestPrintLayout['columns'] = [];
  for (const c of l.columns) {
    if (seen.has(c.key)) continue;
    seen.add(c.key);
    const d = MANIFEST_COLUMNS.find((x) => x.key === c.key);
    columns.push({ key: c.key, label: c.label || (d?.label ?? c.key), show: c.show });
  }
  for (const d of MANIFEST_COLUMNS) {
    if (!seen.has(d.key))
      columns.push({ key: d.key, label: d.label, show: !MANIFEST_DEFAULT_OFF.includes(d.key) });
  }
  // The bilty number identifies each line; it can be renamed or moved but not left off.
  for (const c of columns) if (c.key === 'number') c.show = true;
  return {
    title: l.title || 'Loading manifest',
    columns,
    hide: [...new Set(l.hide)],
    signatures: l.signatures ?? DEFAULT_MANIFEST_SIGNATURES,
    note: l.note ?? null,
    fontSize: l.fontSize,
  };
}

/* ---------- Both ---------- */

export const printLayoutsSchema = z.object({
  bilty: biltyPrintLayoutSchema.prefault({}),
  manifest: manifestPrintLayoutSchema.prefault({}),
});
export type PrintLayoutsInput = z.infer<typeof printLayoutsSchema>;

export interface PrintLayoutsDto {
  bilty: BiltyPrintLayout;
  manifest: ManifestPrintLayout;
}

/** Stored layouts (or nothing yet) as the prints use them. */
export function resolvePrintLayouts(stored: unknown): PrintLayoutsDto {
  const s = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;
  return {
    bilty: resolveBiltyPrintLayout(s.bilty as Partial<BiltyPrintLayoutInput>),
    manifest: resolveManifestPrintLayout(s.manifest as Partial<ManifestPrintLayoutInput>),
  };
}
