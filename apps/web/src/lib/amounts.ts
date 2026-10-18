import { kgToGrams, rupeesToPaise } from '@railivo/shared';

/** Reads a typed rupee amount ("1,250.50", "₹40") into paise. Blank → null. */
export function readRupees(value: string): { paise: number | null; error?: string } {
  const cleaned = value.replace(/[₹,\s]/g, '');
  if (!cleaned) return { paise: null };
  try {
    return { paise: rupeesToPaise(cleaned) };
  } catch {
    return { paise: null, error: 'Enter an amount in rupees, e.g. 250 or 250.50' };
  }
}

/** Reads a typed weight in kg ("12.5") into grams. Blank → null. */
export function readKg(value: string): { grams: number | null; error?: string } {
  const cleaned = value.replace(/[,\s]/g, '');
  if (!cleaned) return { grams: null };
  try {
    return { grams: kgToGrams(cleaned) };
  } catch {
    return { grams: null, error: 'Enter a weight in kg, e.g. 12.5' };
  }
}

/** Grams for display in a kg input: 12500 → "12.5". */
export function gramsToKgInput(grams: number): string {
  return String(grams / 1000);
}

/** e.g. 12500 → "12.5 kg". */
export function formatKg(grams: number): string {
  return `${(grams / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 })} kg`;
}
