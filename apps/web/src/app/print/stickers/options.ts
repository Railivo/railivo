import {
  isStickerLayoutChoice,
  pickStickerTemplate,
  type StickerLayoutChoice,
  type StickerSettings,
  stickerLayout,
  stickerPages,
} from '@railivo/shared';

export type StickerSearch = { layout?: string; skip?: string; lines?: string; t?: string };

/** Reads the toolbar's choices from the address. */
export function stickerOptions(search: StickerSearch, count: number, settings: StickerSettings) {
  const choice: StickerLayoutChoice = isStickerLayoutChoice(search.layout) ? search.layout : 'auto';
  const layout = stickerLayout(count, choice);
  const asked = Number(search.skip);
  const skip = Number.isInteger(asked) && asked > 0 ? Math.min(asked, layout.perPage - 1) : 0;
  return {
    choice,
    layout,
    skip,
    template: pickStickerTemplate(settings, search.t),
    cutLines: search.lines !== '0',
    pages: stickerPages(Array(count).fill(0), layout.perPage, skip).length,
  };
}
