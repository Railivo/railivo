import { z } from 'zod';

/**
 * Marking stickers: one per package, "3 of 10", on A4 sticker paper or a label printer
 * (docs/PLAN.md 5.11). The layout is worked out here so it can be tested.
 */

/** A4 grids, from one big sticker to the most that stay readable (20 a page). */
export const A4_GRIDS = [
  { perPage: 1, cols: 1, rows: 1 },
  { perPage: 2, cols: 1, rows: 2 },
  { perPage: 4, cols: 2, rows: 2 },
  { perPage: 6, cols: 2, rows: 3 },
  { perPage: 8, cols: 2, rows: 4 },
  { perPage: 10, cols: 2, rows: 5 },
  { perPage: 12, cols: 3, rows: 4 },
  { perPage: 16, cols: 4, rows: 4 },
  { perPage: 20, cols: 4, rows: 5 },
] as const;

export const STICKER_MAX_PER_PAGE = 20;

/** `auto`, a fixed A4 grid (e.g. `a4-12` for pre-cut sheets), or the label printer. */
export type StickerLayoutChoice = 'auto' | `a4-${number}` | 'label-100x150';

export interface StickerLayout {
  paper: 'A4' | 'LABEL_100x150';
  cols: number;
  rows: number;
  perPage: number;
  /** One sticker's size in millimetres. */
  widthMm: number;
  heightMm: number;
  /** Text and QR sizes grow with the sticker. */
  scale: number;
}

/** A4 with 6 mm margins all round. */
const A4_W = 210 - 12;
const A4_H = 297 - 12;

function a4(grid: (typeof A4_GRIDS)[number]): StickerLayout {
  const widthMm = A4_W / grid.cols;
  const heightMm = A4_H / grid.rows;
  return {
    paper: 'A4',
    ...grid,
    widthMm,
    heightMm,
    // A 4 × 5 sticker (49.5 × 57 mm) is the base size.
    scale: Math.min(widthMm / 49.5, heightMm / 57),
  };
}

/**
 * The layout for this many stickers. Auto picks the biggest stickers that put them all on one
 * page, up to 20 a page; more than 20 continue on further pages.
 */
export function stickerLayout(count: number, choice: StickerLayoutChoice = 'auto'): StickerLayout {
  if (choice === 'label-100x150') {
    return {
      paper: 'LABEL_100x150',
      cols: 1,
      rows: 1,
      perPage: 1,
      widthMm: 100,
      heightMm: 150,
      scale: 100 / 49.5 / 1.15,
    };
  }
  if (choice !== 'auto') {
    const fixed = A4_GRIDS.find((g) => `a4-${g.perPage}` === choice);
    if (fixed) return a4(fixed);
  }
  const n = Math.max(1, count);
  const grid =
    A4_GRIDS.find((g) => g.perPage >= Math.min(n, STICKER_MAX_PER_PAGE)) ??
    A4_GRIDS[A4_GRIDS.length - 1];
  return a4(grid as (typeof A4_GRIDS)[number]);
}

export const STICKER_LAYOUT_LABELS: { value: StickerLayoutChoice; label: string }[] = [
  { value: 'auto', label: 'Auto: fit the packages on one A4 page (up to 20)' },
  ...A4_GRIDS.map((g) => ({
    value: `a4-${g.perPage}` as StickerLayoutChoice,
    label: `A4, ${g.perPage} a page (${g.cols} × ${g.rows})`,
  })),
  { value: 'label-100x150', label: 'Label printer, 100 × 150 mm (4 × 6 in)' },
];

export function isStickerLayoutChoice(value: unknown): value is StickerLayoutChoice {
  return STICKER_LAYOUT_LABELS.some((l) => l.value === value);
}

export interface StickerSource {
  id: string;
  packages: number;
}

/** One entry per package, numbered within its bilty. */
export function stickerList<T extends StickerSource>(
  bilties: T[],
): { bilty: T; index: number; of: number }[] {
  return bilties.flatMap((bilty) =>
    Array.from({ length: Math.max(1, bilty.packages) }, (_, i) => ({
      bilty,
      index: i + 1,
      of: Math.max(1, bilty.packages),
    })),
  );
}

/**
 * Splits stickers into pages. `skip` leaves that many places empty at the start of the first
 * page, to use a sheet that is already partly used.
 */
export function stickerPages<T>(stickers: T[], perPage: number, skip = 0): (T | null)[][] {
  const lead = Math.max(0, Math.min(skip, perPage - 1));
  const cells: (T | null)[] = [...Array<null>(lead).fill(null), ...stickers];
  const pages: (T | null)[][] = [];
  for (let i = 0; i < cells.length; i += perPage) pages.push(cells.slice(i, i + perPage));
  return pages.length ? pages : [[]];
}

/** What a sticker's QR code holds, for scanning a package in the apps later. */
export function stickerCode(biltyNumber: string, index: number, of: number) {
  return `RLV|${biltyNumber}|${index}/${of}`;
}

/* ----- Sticker layouts each company designs (Settings → Stickers) ----- */

/** What a sticker line can show; written in a line as {key}. */
export const STICKER_FIELDS = [
  { key: 'to_code', label: 'Destination station code', example: 'MAS' },
  { key: 'to_city', label: 'Destination city', example: 'Chennai' },
  { key: 'from_code', label: 'Origin station code', example: 'RJT' },
  { key: 'from_city', label: 'Origin city', example: 'Rajkot' },
  { key: 'agent', label: 'Destination agent', example: 'Ajit' },
  { key: 'agent_contact', label: 'Agent’s contact person', example: 'Ajit Kumar' },
  { key: 'agent_phone', label: 'Agent’s mobile', example: '98400 12345' },
  { key: 'dest_pkgs', label: 'Packages on the load to this destination', example: '12' },
  { key: 'dest_pkg', label: 'This package’s number among them', example: '5' },
  { key: 'pkgs', label: 'Packages on the bilty', example: '4' },
  { key: 'pkg', label: 'This package’s number on the bilty', example: '2' },
  { key: 'consignee', label: 'Consignee', example: 'Sri Murugan Traders' },
  { key: 'consignee_mobile', label: 'Consignee’s mobile', example: '94440 55555' },
  { key: 'consignor', label: 'Consignor', example: 'Shree Hardware' },
  { key: 'bilty_no', label: 'Bilty number', example: 'NL/RJT/RAIL/26-27/0042' },
  { key: 'bilty_seq', label: 'Bilty number, last part', example: '0042' },
  { key: 'date', label: 'Bilty date', example: '21 Oct 2026' },
  { key: 'mode', label: 'Mode', example: 'Rail' },
  { key: 'contents', label: 'Contents', example: 'Hardware' },
  { key: 'packing', label: 'Packing', example: 'Carton' },
  { key: 'load_no', label: 'Load number', example: 'NL/RJT/LOAD/26-27/0007' },
  { key: 'train', label: 'Train number', example: '12163' },
  { key: 'mark', label: 'Your marking code', example: 'NS' },
  { key: 'company', label: 'Your company name', example: 'Naad Logistics' },
] as const;
export type StickerFieldKey = (typeof STICKER_FIELDS)[number]['key'];
export type StickerValues = Partial<Record<StickerFieldKey, string>>;

/** Text sizes in millimetres on a base (20 a page) sticker; they grow with bigger stickers. */
export const STICKER_LINE_SIZES = { XS: 1.8, S: 2.3, M: 2.9, L: 4.2, XL: 6.5, XXL: 11 } as const;
export type StickerLineSize = keyof typeof STICKER_LINE_SIZES;
export const STICKER_LINE_SIZE_LABELS: Record<StickerLineSize, string> = {
  XS: 'Tiny',
  S: 'Small',
  M: 'Medium',
  L: 'Large',
  XL: 'Very large',
  XXL: 'Huge',
};

export const stickerLineSchema = z.object({
  text: z.string().trim().min(1, 'Type something or add a field').max(120),
  size: z.enum(['XS', 'S', 'M', 'L', 'XL', 'XXL']),
  /** Normal, bold, or white on a black box. */
  style: z.enum(['normal', 'bold', 'box']).default('bold'),
  upper: z.boolean().default(false),
  /** Bottom lines sit at the foot of the sticker, next to the QR code. */
  place: z.enum(['top', 'bottom']).default('top'),
});
export type StickerLine = z.infer<typeof stickerLineSchema>;

export const stickerTemplateSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{1,40}$/),
  name: z.string().trim().min(1, 'Give the layout a name').max(60),
  lines: z.array(stickerLineSchema).min(1, 'Add at least one line').max(10),
  showQr: z.boolean().default(true),
});
export type StickerTemplate = z.infer<typeof stickerTemplateSchema>;

export const stickerSettingsSchema = z
  .object({
    templates: z.array(stickerTemplateSchema).min(1).max(10),
    defaultId: z.string(),
    /**
     * The company's short marking code, e.g. NS, printed by {mark} so the destination knows whose
     * parcels these are. Empty uses the company code from bilty numbers.
     */
    markCode: z
      .string()
      .trim()
      .max(12, 'Keep the marking code short, up to 12 characters')
      .regex(/^[A-Za-z0-9 .&-]*$/, 'Use letters and numbers')
      .optional(),
  })
  .refine((s) => s.templates.some((t) => t.id === s.defaultId), {
    message: 'Choose which layout is used first',
    path: ['defaultId'],
  })
  .refine((s) => new Set(s.templates.map((t) => t.id)).size === s.templates.length, {
    message: 'Two layouts have the same id',
    path: ['templates'],
  });
export type StickerSettings = z.infer<typeof stickerSettingsSchema>;

const line = (
  text: string,
  size: StickerLineSize,
  style: StickerLine['style'],
  place: StickerLine['place'] = 'top',
  upper = false,
): StickerLine => ({ text, size, style, upper, place });

/** Every company starts with these two; both can be changed or replaced. */
export const DEFAULT_STICKER_SETTINGS: StickerSettings = {
  defaultId: 'standard',
  templates: [
    {
      id: 'standard',
      name: 'Standard',
      showQr: true,
      lines: [
        line('{company}', 'S', 'bold'),
        line('{to_code}', 'XXL', 'bold', 'top', true),
        line('{to_city}', 'M', 'bold'),
        line('From {from_code} · {from_city}', 'S', 'normal'),
        line('{consignee}', 'M', 'bold'),
        line('{bilty_no}', 'S', 'bold', 'bottom'),
        line('{date}', 'XS', 'normal', 'bottom'),
        line('{pkg} / {pkgs}', 'L', 'box', 'bottom'),
      ],
    },
    {
      id: 'load-marking',
      name: 'Load marking',
      showQr: false,
      lines: [
        line('{to_code}/{mark}/{dest_pkgs}/{agent}', 'XL', 'bold', 'top', true),
        line('{to_city}', 'L', 'bold'),
        line('Agent {agent_phone}', 'M', 'bold'),
        line('{dest_pkg} of {dest_pkgs}', 'L', 'box', 'bottom'),
        line('{load_no} · {bilty_no}', 'XS', 'normal', 'bottom'),
      ],
    },
  ],
};

const TOKEN = /\{([a-z_]+)\}/g;
const KNOWN = new Set<string>(STICKER_FIELDS.map((f) => f.key));

/** Fills a line's {fields}. A field with no value prints nothing; a misspelt one stays visible. */
export function fillStickerLine(text: string, values: StickerValues, upper = false): string {
  const out = text
    .replace(TOKEN, (match, key: string) =>
      KNOWN.has(key) ? (values[key as StickerFieldKey] ?? '') : match,
    )
    .replace(/\s{2,}/g, ' ')
    .trim();
  return upper ? out.toUpperCase() : out;
}

/** Fields in a line that aren't known, for the settings page to point out. */
export function unknownStickerFields(text: string): string[] {
  return [...text.matchAll(TOKEN)].map((m) => m[1] as string).filter((k) => !KNOWN.has(k));
}

/** The example values from the field list, for the live preview. */
export const STICKER_EXAMPLE_VALUES: StickerValues = Object.fromEntries(
  STICKER_FIELDS.map((f) => [f.key, f.example]),
);

/** Saved settings, or the defaults if nothing (or something no longer valid) is saved. */
export function readStickerSettings(stored: unknown): StickerSettings {
  const parsed = stickerSettingsSchema.safeParse(stored);
  return parsed.success ? parsed.data : DEFAULT_STICKER_SETTINGS;
}

/** The layout to print with: the one asked for, else the company's first choice. */
export function pickStickerTemplate(
  settings: StickerSettings,
  id?: string | null,
): StickerTemplate {
  return (
    settings.templates.find((t) => t.id === id) ??
    settings.templates.find((t) => t.id === settings.defaultId) ??
    (settings.templates[0] as StickerTemplate)
  );
}

/**
 * Package numbers within each destination of a load, in the order given: the 12 parcels to MAS
 * are 1 to 12 of 12, whichever bilties they are on.
 */
export function destinationCounts<T extends { destination: string; packages: number }>(
  bilties: T[],
): { totals: Map<string, number>; firstNumber: Map<T, number> } {
  const totals = new Map<string, number>();
  const firstNumber = new Map<T, number>();
  for (const b of bilties) {
    const sofar = totals.get(b.destination) ?? 0;
    firstNumber.set(b, sofar + 1);
    totals.set(b.destination, sofar + Math.max(1, b.packages));
  }
  return { totals, firstNumber };
}

/**
 * The text size (mm) for a sticker line: as chosen, but big lines shrink to stay on one line
 * across the sticker. They never shrink below Medium; very long text wraps instead.
 */
export function fitStickerText(sizeMm: number, text: string, widthMm: number): number {
  // Bold capitals and digits are about 0.62 of the text size wide.
  const fit = widthMm / (Math.max(1, text.length) * 0.62);
  const floor = Math.min(sizeMm, STICKER_LINE_SIZES.M);
  return Math.max(floor, Math.min(sizeMm, fit));
}
