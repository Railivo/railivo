import { formatInr, type ReportCell, type ReportColumn, type ReportResult } from '@railivo/shared';
import { Card, EmptyState } from './ui';

/** A report cell as shown on screen: money in ₹, weight in kg, dates the Indian way. */
export function showCell(col: ReportColumn, v: ReportCell): string {
  if (v === null || v === undefined || v === '') return '–';
  if (typeof v === 'number') {
    if (col.type === 'money') return formatInr(v);
    if (col.type === 'weight')
      return `${(v / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 })} kg`;
    if (col.type === 'percent') return `${v.toLocaleString('en-IN')}%`;
    return v.toLocaleString('en-IN');
  }
  if (col.type === 'date') {
    return new Date(`${v}T00:00:00`).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
  if (col.type === 'datetime') {
    return new Date(v).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  return v;
}

const numeric = (col: ReportColumn) => ['money', 'int', 'weight', 'percent'].includes(col.type);

/** A report's notice, table with totals, and row count. */
export function ReportTable({ result, canExport }: { result: ReportResult; canExport: boolean }) {
  return (
    <>
      {result.notice ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{result.notice}</p>
      ) : null}
      {result.rows.length === 0 ? (
        result.columns.length ? (
          <EmptyState title="Nothing in this period" />
        ) : null
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-max text-left text-sm">
            <thead>
              <tr>
                {result.columns.map((col) => (
                  <th
                    key={col.key}
                    className={`sticky top-0 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500 ${numeric(col) ? 'text-right' : ''}`}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: report rows have no id
                <tr key={i} className="hover:bg-slate-50">
                  {result.columns.map((col) => (
                    <td
                      key={col.key}
                      className={`border-b border-slate-100 px-3 py-2 align-top ${numeric(col) ? 'text-right tabular-nums' : ''}`}
                    >
                      {showCell(col, row[col.key] ?? null)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {result.totals ? (
              <tfoot>
                <tr className="bg-slate-50 font-semibold">
                  {result.columns.map((col, i) => (
                    <td
                      key={col.key}
                      className={`px-3 py-2 ${numeric(col) ? 'text-right tabular-nums' : ''}`}
                    >
                      {result.totals && col.key in result.totals
                        ? showCell(col, result.totals[col.key] ?? 0)
                        : i === 0
                          ? 'Total'
                          : ''}
                    </td>
                  ))}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </Card>
      )}
      <p className="text-xs text-slate-500">
        {result.rows.length.toLocaleString('en-IN')} rows
        {result.truncated ? ' (first rows only; narrow the filters to see the rest)' : ''}.
        {canExport ? '' : ' Downloading needs full access to reports.'}
      </p>
    </>
  );
}
