import { describe, expect, it } from 'vitest';
import { calculateFreight, chargeableKg, kgToGrams } from './freight';

describe('kgToGrams', () => {
  it.each([
    ['1', 1000],
    ['12.5', 12500],
    ['0.25', 250],
    ['0.250', 250],
    [' 7.125 ', 7125],
  ])('parses %s kg as %i g', (input, expected) => {
    expect(kgToGrams(input)).toBe(expected);
  });

  it.each(['', '-1', '1.2345', 'ten', '1,5'])('rejects %s', (input) => {
    expect(() => kgToGrams(input)).toThrow();
  });
});

describe('chargeableKg', () => {
  it('rounds up to the next whole kg', () => {
    expect(chargeableKg(1000)).toBe(1);
    expect(chargeableKg(1001)).toBe(2);
    expect(chargeableKg(12500)).toBe(13);
  });

  it('charges at least 1 kg', () => {
    expect(chargeableKg(1)).toBe(1);
  });

  it('rejects zero, negative and fractional grams', () => {
    expect(() => chargeableKg(0)).toThrow();
    expect(() => chargeableKg(-5)).toThrow();
    expect(() => chargeableKg(1.5)).toThrow();
  });
});

describe('calculateFreight', () => {
  it('multiplies chargeable kg by the rate', () => {
    // 12.5 kg → 13 kg × ₹17 = ₹221
    expect(calculateFreight({ weightGrams: 12500, ratePerKgPaise: 1700 })).toEqual({
      chargeableKg: 13,
      ratePerKgPaise: 1700,
      weightChargePaise: 22100,
      freightPaise: 22100,
      minChargeApplied: false,
    });
  });

  it('raises the freight to the minimum charge when the weight charge is lower', () => {
    const result = calculateFreight({
      weightGrams: 2000,
      ratePerKgPaise: 500,
      minChargePaise: 15000,
    });
    expect(result.weightChargePaise).toBe(1000);
    expect(result.freightPaise).toBe(15000);
    expect(result.minChargeApplied).toBe(true);
  });

  it('ignores the minimum charge when the weight charge is higher', () => {
    const result = calculateFreight({
      weightGrams: 50000,
      ratePerKgPaise: 500,
      minChargePaise: 15000,
    });
    expect(result.freightPaise).toBe(25000);
    expect(result.minChargeApplied).toBe(false);
  });

  it('rejects fractional paise', () => {
    expect(() => calculateFreight({ weightGrams: 1000, ratePerKgPaise: 10.5 })).toThrow();
  });
});
