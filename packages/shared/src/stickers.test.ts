import { describe, expect, it } from 'vitest';
import { stickerCode, stickerLayout, stickerList, stickerPages } from './stickers';

describe('stickerLayout', () => {
  it('picks the biggest stickers that fit every package on one page', () => {
    expect(stickerLayout(1)).toMatchObject({ perPage: 1, cols: 1, rows: 1 });
    expect(stickerLayout(2)).toMatchObject({ perPage: 2 });
    expect(stickerLayout(3)).toMatchObject({ perPage: 4, cols: 2, rows: 2 });
    expect(stickerLayout(7)).toMatchObject({ perPage: 8 });
    expect(stickerLayout(11)).toMatchObject({ perPage: 12, cols: 3 });
    expect(stickerLayout(20)).toMatchObject({ perPage: 20, cols: 4, rows: 5 });
  });

  it('never goes above 20 a page; more packages take more pages', () => {
    expect(stickerLayout(55)).toMatchObject({ perPage: 20 });
  });

  it('gives bigger text on bigger stickers', () => {
    expect(stickerLayout(1).scale).toBeGreaterThan(stickerLayout(20).scale);
    expect(stickerLayout(20).scale).toBeCloseTo(1, 1);
  });

  it('keeps a chosen sheet or the label printer', () => {
    expect(stickerLayout(3, 'a4-12')).toMatchObject({ perPage: 12 });
    expect(stickerLayout(3, 'label-100x150')).toMatchObject({
      paper: 'LABEL_100x150',
      perPage: 1,
      widthMm: 100,
    });
  });
});

describe('stickerList and stickerPages', () => {
  it('numbers packages within each bilty', () => {
    const list = stickerList([
      { id: 'a', packages: 2 },
      { id: 'b', packages: 1 },
    ]);
    expect(list.map((s) => `${s.bilty.id}${s.index}/${s.of}`)).toEqual(['a1/2', 'a2/2', 'b1/1']);
  });

  it('splits into pages and can start part way down a used sheet', () => {
    expect(stickerPages([1, 2, 3, 4, 5], 4).map((p) => p.length)).toEqual([4, 1]);
    expect(stickerPages([1, 2, 3], 4, 2)).toEqual([[null, null, 1, 2], [3]]);
  });

  it('puts the bilty number and package in the QR code', () => {
    expect(stickerCode('NL/RJT/RAIL/26-27/0001', 3, 10)).toBe('RLV|NL/RJT/RAIL/26-27/0001|3/10');
  });
});
