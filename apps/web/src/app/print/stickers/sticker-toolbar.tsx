'use client';

import { STICKER_LAYOUT_LABELS, type StickerLayoutChoice } from '@railivo/shared';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Hint } from '@/components/hint';

/** Paper and sticker size, where to start on a used sheet, cut lines, and print. */
export function StickerToolbar({
  backHref,
  backLabel,
  choice,
  perPage,
  skip,
  cutLines,
  stickers,
  pages,
  templates,
  templateId,
}: {
  backHref: string;
  backLabel: string;
  choice: StickerLayoutChoice;
  perPage: number;
  skip: number;
  cutLines: boolean;
  stickers: number;
  pages: number;
  templates: { id: string; name: string }[];
  templateId: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value == null) next.delete(key);
    else next.set(key, value);
    router.replace(`${pathname}?${next}`);
  };
  const select = 'rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm shadow-soft';

  return (
    <div className="print:hidden sticky top-0 z-10 border-b border-slate-200 bg-white px-4 py-3">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2">
        <Link href={backHref} className="text-sm text-slate-600 hover:text-slate-900">
          ← {backLabel}
        </Link>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          Layout
          <select value={templateId} onChange={(e) => set('t', e.target.value)} className={select}>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <Hint>
            What each sticker shows. Change the layouts, or make your own, in Settings → Stickers.
          </Hint>
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          Paper
          <select
            value={choice}
            onChange={(e) => set('layout', e.target.value === 'auto' ? null : e.target.value)}
            className={select}
          >
            {STICKER_LAYOUT_LABELS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        {perPage > 1 ? (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            Start at sticker
            <select
              value={skip + 1}
              onChange={(e) =>
                set('skip', e.target.value === '1' ? null : String(Number(e.target.value) - 1))
              }
              className={select}
            >
              {Array.from({ length: perPage }, (_, i) => i + 1).map((place) => (
                <option key={place} value={place}>
                  {place}
                </option>
              ))}
            </select>
            <Hint>
              To use a sheet that already has some stickers taken off, start at the first free
              place. Places are counted left to right, top to bottom.
            </Hint>
          </label>
        ) : null}
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={cutLines}
            onChange={(e) => set('lines', e.target.checked ? null : '0')}
            className="size-4"
          />
          Cut lines
        </label>
        <span className="text-sm text-slate-500">
          {stickers} sticker{stickers === 1 ? '' : 's'} · {pages} page{pages === 1 ? '' : 's'}
        </span>
        <button
          type="button"
          onClick={() => window.print()}
          className="ml-auto rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
        >
          Print
        </button>
      </div>
      <p className="mx-auto mt-1 max-w-5xl text-xs text-slate-500">
        In the print dialog choose scale 100% (“Actual size”) and no headers or footers.{' '}
        {choice === 'label-100x150'
          ? 'Choose the label printer and a 100 × 150 mm label.'
          : 'Use A4 sticker paper: a full sheet you cut on the lines, or a pre-cut sheet with the same number of stickers.'}
      </p>
    </div>
  );
}
