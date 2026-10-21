import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STICKER_SETTINGS,
  destinationCounts,
  fillStickerLine,
  fitStickerText,
  pickStickerTemplate,
  readStickerSettings,
  stickerCode,
  stickerLayout,
  stickerList,
  stickerPages,
  stickerSettingsSchema,
  unknownStickerFields,
} from './stickers';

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

describe('sticker layouts', () => {
  it('fills the owner’s load marking: MAS/NS/12/AJIT', () => {
    const values = { to_code: 'MAS', mark: 'NS', dest_pkgs: '12', agent: 'Ajit' };
    const layout = pickStickerTemplate(DEFAULT_STICKER_SETTINGS, 'load-marking');
    expect(fillStickerLine(layout.lines[0]?.text ?? '', values, true)).toBe('MAS/NS/12/AJIT');
  });

  it('prints nothing for an empty field and keeps a misspelt one visible', () => {
    expect(fillStickerLine('Agent {agent_phone}', {})).toBe('Agent');
    expect(fillStickerLine('{to_cod}', { to_code: 'MAS' })).toBe('{to_cod}');
    expect(unknownStickerFields('{to_cod} {agent}')).toEqual(['to_cod']);
  });

  it('falls back to the defaults when nothing valid is saved', () => {
    expect(readStickerSettings(null)).toEqual(DEFAULT_STICKER_SETTINGS);
    expect(readStickerSettings({ templates: [], defaultId: 'x' })).toEqual(
      DEFAULT_STICKER_SETTINGS,
    );
    expect(pickStickerTemplate(DEFAULT_STICKER_SETTINGS, 'load-marking').name).toBe('Load marking');
    expect(pickStickerTemplate(DEFAULT_STICKER_SETTINGS, 'gone').id).toBe('standard');
  });

  it('refuses a default layout that does not exist', () => {
    const bad = { ...DEFAULT_STICKER_SETTINGS, defaultId: 'nope' };
    expect(stickerSettingsSchema.safeParse(bad).success).toBe(false);
  });

  it('numbers packages within each destination across bilties', () => {
    const a = { destination: 'MAS', packages: 5 };
    const b = { destination: 'HWH', packages: 2 };
    const c = { destination: 'MAS', packages: 7 };
    const { totals, firstNumber } = destinationCounts([a, b, c]);
    expect(totals.get('MAS')).toBe(12);
    expect(totals.get('HWH')).toBe(2);
    expect([firstNumber.get(a), firstNumber.get(b), firstNumber.get(c)]).toEqual([1, 1, 6]);
  });
});

describe('fitStickerText', () => {
  it('shrinks a big line to fit the width, but not below medium', () => {
    // MAS/NS/12/AJIT is 14 characters; 45 mm wide fits about 5.2 mm text.
    expect(fitStickerText(6.5, 'MAS/NS/12/AJIT', 45)).toBeCloseTo(5.18, 1);
    expect(fitStickerText(6.5, 'MAS', 45)).toBe(6.5);
    expect(fitStickerText(6.5, 'A VERY LONG LINE OF TEXT THAT WRAPS', 45)).toBe(2.9);
  });
});
