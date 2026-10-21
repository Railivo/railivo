import { z } from 'zod';
import { compileFormula, FormulaError, type FormulaScope, runFormula } from './formula';
import type { ReportCell, ReportColumn, ReportQuery, ReportResult } from './reports';

/**
 * Saved reports (docs/PLAN.md 9d, 3F-4a): a report from the catalogue with its filters, and a
 * layout the company chose: which columns in which order and under what names, which rows (a
 * condition), grouping with totals, and sorting. The API runs the report as usual, then
 * `applyReportLayout` shapes the result; the page and the Excel file show the same thing.
 */

/** Rolling periods, so a saved "this month" report stays useful. */
export const REPORT_PERIODS = [
  'today',
  'yesterday',
  'this_month',
  'last_month',
  'this_fy',
  'last_fy',
  'custom',
] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];
export const REPORT_PERIOD_LABELS: Record<ReportPeriod, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  this_month: 'This month',
  last_month: 'Last month',
  this_fy: 'This financial year',
  last_fy: 'Last financial year',
  custom: 'Fixed dates',
};

const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The dates a period covers, as of `today` (YYYY-MM-DD, Indian date). Null for fixed dates. */
export function periodRange(
  period: ReportPeriod,
  today: string,
): { from: string; to: string } | null {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  switch (period) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday': {
      const t = new Date(Date.UTC(y, m - 1, d - 1));
      const s = t.toISOString().slice(0, 10);
      return { from: s, to: s };
    }
    case 'this_month':
      return { from: iso(y, m, 1), to: today };
    case 'last_month': {
      const ly = m === 1 ? y - 1 : y;
      const lm = m === 1 ? 12 : m - 1;
      return { from: iso(ly, lm, 1), to: iso(ly, lm, lastDay(ly, lm)) };
    }
    case 'this_fy': {
      const start = m >= 4 ? y : y - 1;
      return { from: iso(start, 4, 1), to: today };
    }
    case 'last_fy': {
      const start = m >= 4 ? y - 1 : y - 2;
      return { from: iso(start, 4, 1), to: iso(start + 1, 3, 31) };
    }
    default:
      return null;
  }
}

function blank(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}
const optionalText = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());
const date = z.preprocess(blank, z.iso.date().optional());

export const reportLayoutSchema = z.object({
  /** Columns to show, in order, with an optional new heading. Empty: all, as the report has them. */
  columns: z
    .array(z.object({ key: z.string().min(1).max(60), label: optionalText(60) }))
    .max(60)
    .default([]),
  /** Only rows where this holds, e.g. grandTotal > 5000 (money in ₹, weight in kg). */
  where: optionalText(300),
  /** One row per value of this column, with a count and the sums of number columns. */
  groupBy: optionalText(60),
  /** For a date column: one row per day or per month. */
  groupDate: z.enum(['day', 'month']).default('day'),
  sortBy: optionalText(60),
  sortDir: z.enum(['asc', 'desc']).default('asc'),
});
export type ReportLayout = z.infer<typeof reportLayoutSchema>;

/** The filters a saved report keeps; the period is resolved each time it runs. */
export const savedReportFiltersSchema = z.object({
  period: z.enum(REPORT_PERIODS).default('this_month'),
  from: date,
  to: date,
  branchId: z.preprocess(blank, z.uuid().optional()),
  mode: optionalText(10),
  stationId: z.preprocess(blank, z.uuid().optional()),
  partyId: z.preprocess(blank, z.uuid().optional()),
  agentId: z.preprocess(blank, z.uuid().optional()),
  groupBy: optionalText(30),
  side: optionalText(30),
});
export type SavedReportFilters = z.infer<typeof savedReportFiltersSchema>;

export const savedReportInputSchema = z
  .object({
    name: z.string().trim().min(2, 'Name the report').max(80),
    reportKey: z.string().min(1).max(60),
    description: optionalText(200),
    filters: savedReportFiltersSchema.default({ period: 'this_month' }),
    layout: reportLayoutSchema.default({ columns: [], groupDate: 'day', sortDir: 'asc' }),
    /** Everyone who can see the base report sees it too; otherwise only its owner. */
    isShared: z.boolean().default(false),
  })
  .superRefine((r, ctx) => {
    if (r.filters.period === 'custom' && (!r.filters.from || !r.filters.to)) {
      ctx.addIssue({ code: 'custom', path: ['filters', 'from'], message: 'Choose both dates' });
    }
    if (r.layout.where) {
      try {
        compileFormula(r.layout.where);
      } catch (error) {
        ctx.addIssue({
          code: 'custom',
          path: ['layout', 'where'],
          message: error instanceof FormulaError ? error.message : 'This could not be read',
        });
      }
    }
  });
export type SavedReportInput = z.infer<typeof savedReportInputSchema>;

export interface SavedReportDto extends SavedReportInput {
  id: string;
  /** Title of the catalogue report it is built on. */
  reportTitle: string;
  ownerName: string | null;
  /** The person looking at it made it. */
  mine: boolean;
  updatedAt: string;
}

/** The report's query for a run: saved filters, the period resolved, then any changes made now. */
export function savedReportQuery(
  filters: SavedReportFilters,
  today: string,
  override: ReportQuery = {},
): ReportQuery {
  const range = periodRange(filters.period, today) ?? { from: filters.from, to: filters.to };
  const q: ReportQuery = {
    from: range.from,
    to: range.to,
    branchId: filters.branchId,
    mode: filters.mode,
    stationId: filters.stationId,
    partyId: filters.partyId,
    agentId: filters.agentId,
    groupBy: filters.groupBy,
    side: filters.side,
  };
  for (const [k, v] of Object.entries(override)) if (v) q[k as keyof ReportQuery] = v;
  return Object.fromEntries(Object.entries(q).filter(([, v]) => v)) as ReportQuery;
}

const NUMBER_TYPES = ['money', 'int', 'weight', 'percent'];
const SUM_TYPES = ['money', 'int', 'weight'];

/** A row as the condition sees it: money in rupees and weight in kg, like the rest of the studio. */
function scopeOf(columns: ReportColumn[], row: Record<string, ReportCell>): FormulaScope {
  const scope: FormulaScope = {};
  for (const col of columns) {
    const v = row[col.key] ?? null;
    if (typeof v === 'number' && col.type === 'money') scope[col.key] = v / 100;
    else if (typeof v === 'number' && col.type === 'weight') scope[col.key] = v / 1000;
    else scope[col.key] = v;
  }
  return scope;
}

function compare(a: ReportCell, b: ReportCell): number {
  if (a === null || a === undefined) return b === null || b === undefined ? 0 : 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'en-IN', { numeric: true });
}

export class ReportLayoutError extends Error {}

/** Shapes a report's result by a saved layout. Totals are worked out again from what is shown. */
export function applyReportLayout(result: ReportResult, layout: ReportLayout): ReportResult {
  const known = new Map(result.columns.map((c) => [c.key, c]));
  let rows = result.rows;

  if (layout.where) {
    // A name the report has no column for would quietly match nothing; say which instead.
    const unknown = compileFormula(layout.where).names.filter((n) => !known.has(n));
    if (unknown.length) {
      throw new ReportLayoutError(
        `The row condition uses ${unknown.join(', ')}, which this report doesn't have`,
      );
    }
    rows = rows.filter((row) => {
      try {
        return Boolean(runFormula(layout.where as string, scopeOf(result.columns, row)));
      } catch (error) {
        throw new ReportLayoutError(
          `The row condition could not be worked out: ${(error as Error).message}`,
        );
      }
    });
  }

  let columns = result.columns;
  let summed: string[] | null = result.totals ? Object.keys(result.totals) : null;

  const group = layout.groupBy ? known.get(layout.groupBy) : undefined;
  if (group) {
    const byMonth =
      layout.groupDate === 'month' && (group.type === 'date' || group.type === 'datetime');
    const keyOf = (row: Record<string, ReportCell>) => {
      const v = row[group.key] ?? null;
      if (v === null || v === '') return null;
      if (group.type === 'datetime' && typeof v === 'string') {
        // Indian date of the moment.
        const day = new Date(Date.parse(v) + 330 * 60_000).toISOString().slice(0, 10);
        return byMonth ? day.slice(0, 7) : day;
      }
      return byMonth && typeof v === 'string' ? v.slice(0, 7) : v;
    };
    const sums = result.columns.filter((c) => SUM_TYPES.includes(c.type) && c.key !== group.key);
    const groups = new Map<string, { key: ReportCell; count: number; sums: number[] }>();
    for (const row of rows) {
      const k = keyOf(row);
      const id = String(k);
      let g = groups.get(id);
      if (!g) {
        g = { key: k, count: 0, sums: sums.map(() => 0) };
        groups.set(id, g);
      }
      g.count++;
      const totals = g.sums;
      sums.forEach((c, i) => {
        const v = row[c.key];
        if (typeof v === 'number') totals[i] = (totals[i] ?? 0) + v;
      });
    }
    const groupCol: ReportColumn = {
      ...group,
      type: byMonth ? 'text' : group.type === 'datetime' ? 'date' : group.type,
    };
    columns = [groupCol, { key: '_count', label: 'Rows', type: 'int' }, ...sums];
    rows = [...groups.values()].map((g) => {
      const row: Record<string, ReportCell> = { [group.key]: g.key, _count: g.count };
      sums.forEach((c, i) => {
        row[c.key] = g.sums[i] ?? 0;
      });
      return row;
    });
    if (!layout.sortBy) rows.sort((a, b) => compare(a[group.key] ?? null, b[group.key] ?? null));
    summed = ['_count', ...sums.map((c) => c.key)];
  }

  // Columns chosen, in order, renamed; ones the report doesn't have (any more) are skipped.
  if (layout.columns.length) {
    const present = new Map(columns.map((c) => [c.key, c]));
    const chosen = layout.columns
      .map((c) => {
        const col = present.get(c.key);
        return col ? { ...col, label: c.label || col.label } : null;
      })
      .filter((c): c is ReportColumn => c !== null);
    // A grouped report always keeps its group column first, with the count after it.
    if (group) {
      const at = chosen.findIndex((c) => c.key === group.key);
      const groupCol = at >= 0 ? chosen.splice(at, 1)[0] : present.get(group.key);
      chosen.unshift(groupCol as ReportColumn);
      if (!chosen.some((c) => c.key === '_count')) {
        chosen.splice(1, 0, present.get('_count') as ReportColumn);
      }
    }
    if (chosen.length) columns = chosen;
  }

  if (layout.sortBy && columns.some((c) => c.key === layout.sortBy)) {
    const key = layout.sortBy;
    const dir = layout.sortDir === 'desc' ? -1 : 1;
    rows = [...rows].sort((a, b) => dir * compare(a[key] ?? null, b[key] ?? null));
  }

  const shown = new Set(columns.map((c) => c.key));
  const totalKeys = (summed ?? []).filter((k) => shown.has(k));
  const totals = totalKeys.length
    ? Object.fromEntries(
        totalKeys.map((k) => [
          k,
          rows.reduce((s, r) => s + (typeof r[k] === 'number' ? (r[k] as number) : 0), 0),
        ]),
      )
    : null;
  return { ...result, columns, rows, totals };
}

/** Numbers can be summed; the builder offers the rest for grouping. */
export function isNumberColumn(col: ReportColumn): boolean {
  return NUMBER_TYPES.includes(col.type);
}
