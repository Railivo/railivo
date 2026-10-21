import type { ReportCell, ReportColumn, ReportResult } from '@railivo/shared';
import ExcelJS from 'exceljs';

const IST_OFFSET_MS = 330 * 60 * 1000;

/** A cell as it goes into a file: money and weights converted to rupees and kg. */
function fileValue(col: ReportColumn, value: ReportCell): string | number | Date | null {
  if (value === null || value === undefined) return null;
  switch (col.type) {
    case 'money':
      return typeof value === 'number' ? value / 100 : value;
    case 'weight':
      return typeof value === 'number' ? value / 1000 : value;
    case 'date':
      return typeof value === 'string' ? new Date(`${value}T00:00:00Z`) : value;
    case 'datetime':
      // Excel has no time zones: store the Indian wall-clock time.
      return typeof value === 'string' ? new Date(Date.parse(value) + IST_OFFSET_MS) : value;
    default:
      return value;
  }
}

function header(col: ReportColumn) {
  return col.type === 'money'
    ? `${col.label} (₹)`
    : col.type === 'weight'
      ? `${col.label} (kg)`
      : col.label;
}

/** A safe file name, e.g. bilty-register_2026-10-01_2026-10-20. */
export function fileName(result: ReportResult, from: string, to: string, ext: 'xlsx' | 'csv') {
  return `${result.key}_${from}_${to}.${ext}`;
}

/** CSV with a byte-order mark so Excel opens Indian-language text correctly. */
export function toCsv(result: ReportResult): string {
  const quote = (v: unknown) => {
    if (v === null || v === undefined) return '';
    let s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
    // Cells starting with these could run as formulas when opened in a spreadsheet.
    if (/^[=+\-@\t\r]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [
    result.columns.map((col) => quote(header(col))).join(','),
    ...result.rows.map((row) =>
      result.columns
        .map((col) => {
          const raw = row[col.key] ?? null;
          if (col.type === 'datetime' && typeof raw === 'string') {
            return quote(new Date(raw).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }));
          }
          return quote(fileValue(col, raw));
        })
        .join(','),
    ),
  ];
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** An Excel workbook: title, filters, the table with number formats, and totals. */
export async function toXlsx(result: ReportResult, companyName: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Railivo';
  // Excel sheet names can't hold some characters, and stop at 31.
  const ws = wb.addWorksheet(result.title.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31));
  ws.addRow([`${companyName} · ${result.title}`]).font = { bold: true, size: 13 };
  ws.addRow([result.subtitle]).font = { color: { argb: 'FF555555' } };
  if (result.notice) ws.addRow([result.notice]).font = { italic: true };
  ws.addRow([]);
  const head = ws.addRow(result.columns.map(header));
  head.font = { bold: true };
  head.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF2F7' } };
  });
  const firstDataRow = ws.rowCount + 1;
  for (const row of result.rows) {
    ws.addRow(result.columns.map((col) => fileValue(col, row[col.key] ?? null)));
  }
  if (result.totals) {
    const totals = ws.addRow(
      result.columns.map((col, i) =>
        col.key in (result.totals ?? {})
          ? fileValue(col, result.totals?.[col.key] ?? 0)
          : i === 0
            ? 'Total'
            : null,
      ),
    );
    totals.font = { bold: true };
  }
  result.columns.forEach((col, i) => {
    const column = ws.getColumn(i + 1);
    column.numFmt =
      col.type === 'money'
        ? '#,##0.00'
        : col.type === 'weight'
          ? '#,##0.000'
          : col.type === 'date'
            ? 'dd-mm-yyyy'
            : col.type === 'datetime'
              ? 'dd-mm-yyyy hh:mm'
              : col.type === 'percent'
                ? '0.0'
                : '';
    column.width = Math.min(48, Math.max(header(col).length + 2, col.type === 'text' ? 18 : 14));
  });
  ws.views = [{ state: 'frozen', ySplit: firstDataRow - 1 }];
  if (result.truncated)
    ws.addRow([`Only the first ${result.rows.length} rows; narrow the filters for the rest.`]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
