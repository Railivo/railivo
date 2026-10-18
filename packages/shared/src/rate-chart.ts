import { rupeesToPaise } from './money';

/**
 * Reads a rate chart pasted from a spreadsheet (docs/PLAN.md section 9).
 *
 * Expected columns, tab-separated:
 *   FROM | STN CODE | TO | STN CODE | RATE (₹/kg) | [COST (₹/kg)] | [MIN CHARGE (₹)]
 *
 * - Header rows and section rows (e.g. "UP (going from rjt and adi)") are skipped.
 * - Several stations in one cell ("HWH/SHM", "R , BSP , JBP") each get the same rate.
 *   When the name cell lists the same number of names ("RAIPUR,BILASPUR,JABALPUR"), each
 *   station gets its own name.
 * - "BANDRA (MUMBAI)" becomes station "Bandra (Mumbai)" in city "Mumbai".
 * - Rows without a rate are skipped and reported.
 */

export interface ParsedStation {
  code: string;
  name: string;
  city: string;
}

export interface ParsedRate {
  lineNumber: number;
  originCode: string;
  destinationCode: string;
  ratePerKgPaise: number;
  costPerKgPaise: number | null;
  minChargePaise: number | null;
}

export interface SkippedLine {
  lineNumber: number;
  text: string;
  reason: string;
}

export interface ParsedRateChart {
  stations: ParsedStation[];
  rates: ParsedRate[];
  skipped: SkippedLine[];
  warnings: string[];
}

const CODE_PATTERN = /^[A-Z]{1,8}$/;

function splitCells(line: string): string[] {
  const cells = line.includes('\t') ? line.split('\t') : line.split(/\s{2,}/);
  return cells.map((cell) => cell.trim());
}

function splitList(cell: string, separators: RegExp): string[] {
  return cell
    .split(separators)
    .map((part) => part.trim())
    .filter(Boolean);
}

function titleCase(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\s*\(\s*/g, ' (')
    .replace(/\s*\)/g, ')')
    .trim()
    .replace(/(^|[\s(])(\p{L})/gu, (_match, before: string, letter: string) => {
      return before + letter.toUpperCase();
    });
}

function toStation(code: string, rawName: string): ParsedStation {
  const name = titleCase(rawName);
  const inBrackets = /\(([^)]+)\)/.exec(name);
  return { code, name, city: inBrackets?.[1]?.trim() ?? name };
}

/** Expands a name cell and code cell into stations, pairing names to codes when counts match. */
function expandStations(nameCell: string, codeCell: string): ParsedStation[] | string {
  const codes = splitList(codeCell.toUpperCase(), /[/,]/);
  if (codes.length === 0) return 'Missing station code';
  const invalid = codes.find((code) => !CODE_PATTERN.test(code));
  if (invalid) return `"${invalid}" is not a valid station code`;
  if (!nameCell) return 'Missing station name';

  const names = splitList(nameCell, /,/);
  return codes.map((code, index) =>
    toStation(code, names.length === codes.length ? (names[index] as string) : nameCell),
  );
}

function parseRupees(cell: string | undefined): number | null | 'invalid' {
  const cleaned = (cell ?? '').replace(/₹|rs\.?|inr|\/-/gi, '').trim();
  if (!cleaned) return null;
  try {
    return rupeesToPaise(cleaned);
  } catch {
    return 'invalid';
  }
}

function isHeader(cells: string[]): boolean {
  const joined = cells.join(' ').toUpperCase();
  return (
    joined.includes('STN CODE') || (cells[0]?.toUpperCase() === 'FROM' && joined.includes('TO'))
  );
}

export function parseRateChart(text: string): ParsedRateChart {
  const stations = new Map<string, ParsedStation>();
  const rates = new Map<string, ParsedRate>();
  const skipped: SkippedLine[] = [];
  const warnings: string[] = [];

  const lines = text.split(/\r?\n/);
  for (const [index, rawLine] of lines.entries()) {
    const lineNumber = index + 1;
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;

    const parsed = parseLine(splitCells(line));
    if (typeof parsed === 'string') {
      skipped.push({ lineNumber, text: line.trim(), reason: parsed });
      continue;
    }
    const { origins, destinations, rate, cost, minCharge } = parsed;

    for (const station of [...origins, ...destinations]) {
      const existing = stations.get(station.code);
      if (!existing || existing.name === station.name) {
        stations.set(station.code, existing ?? station);
        continue;
      }
      // A specific name ("Raipur") beats a grouped one ("Raipur,Bilaspur,Jabalpur").
      const existingGrouped = existing.name.includes(',');
      const newGrouped = station.name.includes(',');
      if (existingGrouped && !newGrouped) {
        stations.set(station.code, station);
      } else if (!existingGrouped && !newGrouped) {
        warnings.push(
          `Line ${lineNumber}: ${station.code} is named "${station.name}" here but "${existing.name}" earlier; keeping "${existing.name}".`,
        );
      }
    }

    for (const origin of origins) {
      for (const destination of destinations) {
        if (origin.code === destination.code) {
          warnings.push(
            `Line ${lineNumber}: ${origin.code} → ${origin.code} ignored (same station).`,
          );
          continue;
        }
        const key = `${origin.code}>${destination.code}`;
        const previous = rates.get(key);
        if (previous) {
          warnings.push(
            `Line ${lineNumber}: ${origin.code} → ${destination.code} also appears on line ${previous.lineNumber}; using line ${lineNumber}.`,
          );
        }
        rates.set(key, {
          lineNumber,
          originCode: origin.code,
          destinationCode: destination.code,
          ratePerKgPaise: rate,
          costPerKgPaise: cost,
          minChargePaise: minCharge,
        });
      }
    }
  }

  return { stations: [...stations.values()], rates: [...rates.values()], skipped, warnings };
}

interface ParsedLine {
  origins: ParsedStation[];
  destinations: ParsedStation[];
  rate: number;
  cost: number | null;
  minCharge: number | null;
}

/** Reads one row of cells, or returns why the row is skipped. */
function parseLine(cells: string[]): ParsedLine | string {
  if (isHeader(cells)) return 'Header row';
  if (!cells[0]) return 'Section heading';
  if (cells.length < 4) return 'Not enough columns';

  const [fromName = '', fromCode = '', toName = '', toCode = ''] = cells;
  const origins = expandStations(fromName, fromCode);
  if (typeof origins === 'string') return `From: ${origins}`;
  const destinations = expandStations(toName, toCode);
  if (typeof destinations === 'string') return `To: ${destinations}`;

  const rate = parseRupees(cells[4]);
  if (rate === null) return 'No rate given';
  if (rate === 'invalid') return `Rate "${cells[4]}" is not a number`;
  const cost = parseRupees(cells[5]);
  if (cost === 'invalid') return `Cost "${cells[5]}" is not a number`;
  const minCharge = parseRupees(cells[6]);
  if (minCharge === 'invalid') return `Minimum charge "${cells[6]}" is not a number`;

  return { origins, destinations, rate, cost, minCharge };
}
