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
