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
