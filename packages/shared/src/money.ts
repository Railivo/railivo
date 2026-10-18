/**
 * All money in Railivo is stored and calculated in paise (whole numbers),
 * never in floating-point rupees (docs/PLAN.md section 9).
 */
export type Paise = number;

const RUPEES_PATTERN = /^(\d+)(?:\.(\d{1,2}))?$/;

/** Parses a rupee amount such as "1250", "1250.5" or "1250.50" into paise. */
export function rupeesToPaise(rupees: string): Paise {
  const match = RUPEES_PATTERN.exec(rupees.trim());
  if (!match) {
    throw new Error(`Invalid rupee amount: "${rupees}"`);
  }
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? '').padEnd(2, '0'));
  const paise = whole * 100 + fraction;
  if (!Number.isSafeInteger(paise)) {
    throw new Error(`Rupee amount too large: "${rupees}"`);
  }
  return paise;
}

export function assertPaise(value: number): asserts value is Paise {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`Paise must be a whole number, got ${value}`);
  }
}

/** Paise as a plain rupee amount for form inputs: 2500 → "25", 1250 → "12.50". */
export function paiseToRupeesInput(paise: Paise): string {
  assertPaise(paise);
  const rupees = Math.trunc(paise / 100);
  const rest = paise % 100;
  return rest === 0 ? String(rupees) : `${rupees}.${String(rest).padStart(2, '0')}`;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function belowHundred(n: number): string {
  if (n < 20) return ONES[n] as string;
  return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(' ');
}

function belowThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  return [hundreds ? `${ONES[hundreds]} Hundred` : '', rest ? belowHundred(rest) : '']
    .filter(Boolean)
    .join(' ');
}

/** Whole rupees in words with Indian grouping: 1,25,000 → "One Lakh Twenty Five Thousand". */
function rupeesInWords(rupees: number): string {
  if (rupees === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(rupees / 1_00_00_000);
  const lakh = Math.floor((rupees % 1_00_00_000) / 1_00_000);
  const thousand = Math.floor((rupees % 1_00_000) / 1000);
  const rest = rupees % 1000;
  if (crore) parts.push(`${crore >= 1000 ? rupeesInWords(crore) : belowThousand(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (rest) parts.push(belowThousand(rest));
  return parts.join(' ');
}

/** For bilties and invoices: 441050 → "Rupees Four Thousand Four Hundred Ten and Fifty Paise Only". */
export function amountInWords(paise: Paise): string {
  assertPaise(paise);
  const rupees = Math.trunc(paise / 100);
  const rest = paise % 100;
  return `Rupees ${rupeesInWords(rupees)}${rest ? ` and ${belowHundred(rest)} Paise` : ''} Only`;
}

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Formats paise for display, e.g. 125050 → "₹1,250.50". */
export function formatInr(paise: Paise): string {
  assertPaise(paise);
  return inrFormatter.format(paise / 100);
}
