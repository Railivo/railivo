import { describe, expect, it } from 'vitest';
import {
  BILTY_PRINT_SECTIONS,
  printLayoutsSchema,
  resolveBiltyPrintLayout,
  resolveManifestPrintLayout,
  resolvePrintLayouts,
} from './print-layouts';

describe('print layouts', () => {
  it('prints as before when a company has not designed anything', () => {
    const { bilty, manifest } = resolvePrintLayouts(null);
    expect(bilty.sections.map((s) => s.key)).toEqual(BILTY_PRINT_SECTIONS.map((s) => s.key));
    expect(bilty.sections.every((s) => s.show)).toBe(true);
    expect(bilty.labels.lrNumber).toBe('L.R. No.');
    expect(bilty.copiesPerPage).toBe(1);
    expect(manifest.title).toBe('Loading manifest');
    expect(manifest.columns.filter((c) => c.show).map((c) => c.key)).not.toContain('dispatch');
    expect(manifest.signatures).toHaveLength(3);
  });

  it('keeps the company’s order and names, and never hides what a bilty must show', () => {
    const l = resolveBiltyPrintLayout({
      sections: [
        { key: 'parties', show: false },
        { key: 'route', show: false },
        { key: 'parties', show: true },
        { key: 'goods', show: false },
      ],
      labels: { lrNumber: 'G.R. No.', consignor: ' ' },
      hide: ['qr', 'qr', 'pan'],
    });
    expect(l.sections.slice(0, 3)).toEqual([
      { key: 'parties', show: true },
      { key: 'route', show: false },
      { key: 'goods', show: true },
    ]);
    // Missing sections come back at the end, shown.
    expect(l.sections.map((s) => s.key)).toHaveLength(BILTY_PRINT_SECTIONS.length);
    expect(l.labels.lrNumber).toBe('G.R. No.');
    expect(l.labels.consignor).toBe("Consignor's M/s");
    expect(l.hide).toEqual(['qr', 'pan']);
  });

  it('lets the manifest columns be chosen, renamed and reordered, bilty number always shown', () => {
    const m = resolveManifestPrintLayout({
      title: 'Challan',
      columns: [
        { key: 'number', label: 'LR', show: false },
        { key: 'dispatch', show: true },
        { key: 'serial', show: false },
      ],
      signatures: [],
    });
    expect(m.title).toBe('Challan');
    expect(m.columns.slice(0, 3)).toEqual([
      { key: 'number', label: 'LR', show: true },
      { key: 'dispatch', label: 'Hub dispatch', show: true },
      { key: 'serial', label: '#', show: false },
    ]);
    expect(m.signatures).toEqual([]);
  });

  it('refuses layouts it can’t print', () => {
    expect(printLayoutsSchema.safeParse({ bilty: { copiesPerPage: 3 } }).success).toBe(false);
    expect(printLayoutsSchema.safeParse({ bilty: { hide: ['gstin'] } }).success).toBe(false);
    expect(printLayoutsSchema.safeParse({}).success).toBe(true);
    // Anything stored that no longer fits prints with the defaults instead of failing.
    expect(resolveBiltyPrintLayout({ fontSize: 'huge' } as never).fontSize).toBe('normal');
  });
});
