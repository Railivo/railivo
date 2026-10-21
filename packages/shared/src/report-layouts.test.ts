import { describe, expect, it } from 'vitest';
import {
  applyReportLayout,
  periodRange,
  reportLayoutSchema,
  savedReportInputSchema,
  savedReportQuery,
} from './report-layouts';
import type { ReportResult } from './reports';

const result: ReportResult = {
  key: 'bilty-register',
  title: 'Bilty register',
  subtitle: '1 Oct 2026 – 31 Oct 2026',
  columns: [
    { key: 'number', label: 'Bilty', type: 'text' },
    { key: 'biltyDate', label: 'Date', type: 'date' },
    { key: 'destination', label: 'To', type: 'text' },
    { key: 'packages', label: 'Packages', type: 'int' },
    { key: 'grandTotal', label: 'Total', type: 'money' },
  ],
  rows: [
    { number: 'A1', biltyDate: '2026-10-01', destination: 'HWH', packages: 2, grandTotal: 100_00 },
    { number: 'A2', biltyDate: '2026-10-02', destination: 'NDLS', packages: 5, grandTotal: 900_00 },
    { number: 'A3', biltyDate: '2026-11-03', destination: 'HWH', packages: 1, grandTotal: 50_00 },
  ],
  totals: { packages: 8, grandTotal: 1050_00 },
  notice: null,
  truncated: false,
};
const layout = (l: Record<string, unknown>) => reportLayoutSchema.parse(l);

describe('saved report layouts', () => {
  it('chooses, orders and renames columns, and totals what is shown', () => {
    const r = applyReportLayout(
      result,
      layout({
        columns: [{ key: 'grandTotal', label: 'Amount' }, { key: 'number' }, { key: 'gone' }],
      }),
    );
    expect(r.columns.map((c) => c.label)).toEqual(['Amount', 'Bilty']);
    expect(r.totals).toEqual({ grandTotal: 1050_00 });
  });

  it('keeps only rows where the condition holds, with money in rupees', () => {
    const r = applyReportLayout(
      result,
      layout({ where: "grandTotal >= 100 and destination = 'HWH'" }),
    );
    expect(r.rows.map((x) => x.number)).toEqual(['A1']);
    expect(r.totals).toEqual({ packages: 2, grandTotal: 100_00 });
  });

  it('groups with a count and sums, by value or by month', () => {
    const byTo = applyReportLayout(result, layout({ groupBy: 'destination' }));
    expect(byTo.columns.map((c) => c.key)).toEqual([
      'destination',
      '_count',
      'packages',
      'grandTotal',
    ]);
    expect(byTo.rows).toEqual([
      { destination: 'HWH', _count: 2, packages: 3, grandTotal: 150_00 },
      { destination: 'NDLS', _count: 1, packages: 5, grandTotal: 900_00 },
    ]);
    expect(byTo.totals).toEqual({ _count: 3, packages: 8, grandTotal: 1050_00 });
    // The group column leads, with the count after it, whatever order the columns were chosen in.
    const chosen = applyReportLayout(
      result,
      layout({
        groupBy: 'destination',
        columns: [{ key: 'packages' }, { key: 'destination', label: 'Where' }, { key: 'number' }],
      }),
    );
    expect(chosen.columns.map((c) => c.label)).toEqual(['Where', 'Rows', 'Packages']);
    const byMonth = applyReportLayout(result, layout({ groupBy: 'biltyDate', groupDate: 'month' }));
    expect(byMonth.rows.map((x) => [x.biltyDate, x._count])).toEqual([
      ['2026-10', 2],
      ['2026-11', 1],
    ]);
  });

  it('sorts by any shown column', () => {
    const r = applyReportLayout(result, layout({ sortBy: 'grandTotal', sortDir: 'desc' }));
    expect(r.rows.map((x) => x.number)).toEqual(['A2', 'A1', 'A3']);
  });

  it('works out rolling periods, Indian financial years included', () => {
    expect(periodRange('this_month', '2026-10-22')).toEqual({
      from: '2026-10-01',
      to: '2026-10-22',
    });
    expect(periodRange('last_month', '2026-03-05')).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
    });
    expect(periodRange('last_month', '2026-01-05')).toEqual({
      from: '2025-12-01',
      to: '2025-12-31',
    });
    expect(periodRange('this_fy', '2026-02-10')).toEqual({ from: '2025-04-01', to: '2026-02-10' });
    expect(periodRange('last_fy', '2026-10-22')).toEqual({ from: '2025-04-01', to: '2026-03-31' });
    expect(periodRange('yesterday', '2026-03-01')).toEqual({
      from: '2026-02-28',
      to: '2026-02-28',
    });
    expect(periodRange('custom', '2026-10-22')).toBeNull();
    expect(
      savedReportQuery(
        { period: 'custom', from: '2026-01-01', to: '2026-01-31', mode: 'RAIL' },
        '2026-10-22',
        {
          mode: 'AIR',
        },
      ),
    ).toEqual({ from: '2026-01-01', to: '2026-01-31', mode: 'AIR' });
  });

  it('checks a saved report before keeping it', () => {
    const base = { name: 'Big HWH bilties', reportKey: 'bilty-register' };
    expect(savedReportInputSchema.safeParse(base).success).toBe(true);
    expect(
      savedReportInputSchema.safeParse({ ...base, filters: { period: 'custom' } }).success,
    ).toBe(false);
    expect(
      savedReportInputSchema.safeParse({ ...base, layout: { where: 'grandTotal >' } }).success,
    ).toBe(false);
  });
});
