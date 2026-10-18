import { assertPaise, type Paise } from './money';

/**
 * Weights are stored and calculated in grams (whole numbers), never floating-point kg
 * (docs/PLAN.md section 9).
 */
export type Grams = number;

const KG_PATTERN = /^(\d+)(?:\.(\d{1,3}))?$/;

/** Parses a weight in kg such as "12", "12.5" or "0.250" into grams. */
export function kgToGrams(kg: string): Grams {
  const match = KG_PATTERN.exec(kg.trim());
  if (!match) {
    throw new Error(`Invalid weight in kg: "${kg}"`);
  }
  const grams = Number(match[1]) * 1000 + Number((match[2] ?? '').padEnd(3, '0'));
  if (!Number.isSafeInteger(grams)) {
    throw new Error(`Weight too large: "${kg}"`);
  }
  return grams;
}

/** Chargeable weight: actual weight rounded up to the next whole kg, at least 1 kg. */
export function chargeableKg(weightGrams: Grams): number {
  if (!Number.isSafeInteger(weightGrams) || weightGrams <= 0) {
    throw new Error(`Weight must be a positive whole number of grams, got ${weightGrams}`);
  }
  return Math.ceil(weightGrams / 1000);
}

export interface FreightInput {
  weightGrams: Grams;
  ratePerKgPaise: Paise;
  minChargePaise?: Paise | null;
}

export interface FreightResult {
  chargeableKg: number;
  ratePerKgPaise: Paise;
  /** Chargeable kg × rate, before any minimum charge. */
  weightChargePaise: Paise;
  freightPaise: Paise;
  minChargeApplied: boolean;
}

/** Freight = chargeable kg × rate per kg, raised to the route's minimum charge if one is set. */
export function calculateFreight({
  weightGrams,
  ratePerKgPaise,
  minChargePaise,
}: FreightInput): FreightResult {
  assertPaise(ratePerKgPaise);
  if (ratePerKgPaise < 0) throw new Error('Rate per kg cannot be negative');
  if (minChargePaise != null) assertPaise(minChargePaise);

  const kg = chargeableKg(weightGrams);
  const weightChargePaise = kg * ratePerKgPaise;
  assertPaise(weightChargePaise);

  const minChargeApplied = minChargePaise != null && minChargePaise > weightChargePaise;
  return {
    chargeableKg: kg,
    ratePerKgPaise,
    weightChargePaise,
    freightPaise: minChargeApplied ? minChargePaise : weightChargePaise,
    minChargeApplied,
  };
}
