import { z } from 'zod';
import { kgToGrams } from './freight';
import type { StationRef } from './masters';
import { rupeesToPaise } from './money';
import { type PortalBookingInput, portalBookingSchema } from './requirements';

/**
 * Bulk booking from the customer portal (docs/PLAN.md milestone 9, decision 0055): many requests
 * in one CSV file, each checked like a single booking and sent to the office as its own request.
 */

export const MAX_BULK_ROWS = 100;

/** The file's columns, in the template's order. Only the first six are required. */
export const BULK_COLUMNS = [
  { key: 'from', label: 'From station code', example: 'RJT' },
  { key: 'to', label: 'To station code', example: 'HWH' },
  { key: 'packages', label: 'Packages', example: '6' },
  { key: 'weight_kg', label: 'Weight in kg', example: '80' },
  { key: 'goods', label: 'Goods', example: 'Brass fittings' },
  { key: 'receiver', label: 'Receiver name', example: 'Kolkata Hardware' },
  { key: 'receiver_mobile', label: 'Receiver mobile', example: '9830000001' },
  { key: 'pickup', label: 'Pick up from you (yes/no)', example: 'no' },
  { key: 'pickup_address', label: 'Pickup address', example: '' },
  { key: 'pickup_pincode', label: 'Pickup pincode', example: '' },
  { key: 'wanted_by', label: 'Wanted by (YYYY-MM-DD)', example: '' },
  { key: 'declared_value', label: 'Declared value in ₹', example: '25000' },
  { key: 'notes', label: 'Notes', example: '' },
] as const;
type BulkKey = (typeof BULK_COLUMNS)[number]['key'];
const REQUIRED: readonly BulkKey[] = ['from', 'to', 'packages', 'weight_kg', 'goods', 'receiver'];

/** The template a customer downloads: the header and one example row. */
export function bulkTemplateCsv(): string {
  return [
    BULK_COLUMNS.map((c) => c.key).join(','),
    BULK_COLUMNS.map((c) => csvCell(c.example)).join(','),
  ].join('\r\n');
}

function csvCell(value: string) {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Splits CSV text into rows of cells: quoted cells, doubled quotes, CRLF or LF, a BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  // Blank lines (often at the end of a spreadsheet export) are not rows.
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export interface BulkRow {
  /** The line in the file, counting the header as 1. */
  line: number;
  /** What the row asks for, in words, for the preview. */
  summary: string;
  input: PortalBookingInput | null;
  errors: string[];
}

export interface BulkParseResult {
  /** A problem with the whole file; no rows are read. */
  fileError: string | null;
  rows: BulkRow[];
}

const YES = ['yes', 'y', 'true', '1', 'haan', 'ha'];

/**
 * Reads a bulk booking file. Station codes are matched to the company's stations; each row is
 * checked with the same schema as a single portal booking.
 */
export function parseBulkBooking(text: string, stations: StationRef[]): BulkParseResult {
  const table = parseCsv(text);
  if (table.length < 2) {
    return {
      fileError: 'The file has no bookings. Use the template and add a row per shipment.',
      rows: [],
    };
  }
  const header = (table[0] ?? []).map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const missing = REQUIRED.filter((k) => !header.includes(k));
  if (missing.length) {
    return {
      fileError: `These columns are missing: ${missing.join(', ')}. Use the template's first row as it is.`,
      rows: [],
    };
  }
  if (table.length - 1 > MAX_BULK_ROWS) {
    return {
      fileError: `Up to ${MAX_BULK_ROWS} bookings in one file. Split it into smaller files.`,
      rows: [],
    };
  }
  const byCode = new Map(stations.map((s) => [s.code.toUpperCase(), s]));
  return {
    fileError: null,
    rows: table.slice(1).map((cells, i) => {
      const get = (k: BulkKey) => (cells[header.indexOf(k)] ?? '').trim();
      const errors: string[] = [];
      const from = byCode.get(get('from').toUpperCase());
      const to = byCode.get(get('to').toUpperCase());
      if (!from) errors.push(`From station "${get('from')}" is not one we serve`);
      if (!to) errors.push(`To station "${get('to')}" is not one we serve`);
      let weightGrams: number | undefined;
      try {
        weightGrams = get('weight_kg') ? kgToGrams(get('weight_kg')) : undefined;
      } catch {
        errors.push('Weight should be a number of kg, like 80 or 12.5');
      }
      let declaredValuePaise: number | undefined;
      try {
        declaredValuePaise = get('declared_value')
          ? rupeesToPaise(get('declared_value').replace(/[₹,\s]/g, ''))
          : undefined;
      } catch {
        errors.push('Declared value should be in rupees, like 25000');
      }
      const summary = `${get('from') || '?'} → ${get('to') || '?'} · ${get('packages') || '?'} pkgs · ${
        get('weight_kg') || '?'
      } kg · ${get('goods') || '?'} → ${get('receiver') || '?'}`;
      if (errors.length) return { line: i + 2, summary, input: null, errors };
      const parsed = portalBookingSchema.safeParse({
        originStationId: from?.id,
        destinationStationId: to?.id,
        packages: get('packages'),
        weightGrams,
        goods: get('goods'),
        declaredValuePaise,
        pickup: YES.includes(get('pickup').toLowerCase()),
        pickupAddress: get('pickup_address'),
        pickupPincode: get('pickup_pincode'),
        wantedBy: get('wanted_by'),
        receiverName: get('receiver'),
        receiverMobile: get('receiver_mobile'),
        notes: get('notes'),
        acceptTerms: true,
      });
      return parsed.success
        ? { line: i + 2, summary, input: parsed.data, errors: [] }
        : {
            line: i + 2,
            summary,
            input: null,
            errors: [...new Set(parsed.error.issues.map((x) => x.message))],
          };
    }),
  };
}

/** What the portal sends: the rows that passed, already checked in the browser. */
export const portalBulkBookingSchema = z.object({
  rows: z.array(portalBookingSchema).min(1, 'No bookings to send').max(MAX_BULK_ROWS),
});
export type PortalBulkBookingInput = z.infer<typeof portalBulkBookingSchema>;
