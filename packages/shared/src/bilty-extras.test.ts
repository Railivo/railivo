import { describe, expect, it } from 'vitest';
import { biltyInputSchema, calculateBiltyTotals, calculateDemurrage } from './bilty';

const totals = (freightPaise: number, roundOff: boolean) =>
  calculateBiltyTotals({
    freightPaise,
    chargesPaise: [],
    advancePaise: 0,
    gstRateBps: 500,
    supplierStateCode: '24',
    originStateCode: '24',
    roundOff,
  });

describe('round-off', () => {
  it('rounds the grand total to the nearest rupee, half a rupee up', () => {
    // ₹1,234.50 freight + 5% GST (CGST ₹30.86 + SGST ₹30.86) = ₹1,296.22 → ₹1,296.00
    expect(totals(123_450, true)).toMatchObject({ grandTotalPaise: 129_600, roundOffPaise: -22 });
    // Off: the exact total, with paise.
    const exact = totals(100_010, false);
    expect(exact.roundOffPaise).toBe(0);
    expect(exact.grandTotalPaise).toBe(exact.subtotalPaise + exact.totalTaxPaise);
    expect(exact.grandTotalPaise % 100).not.toBe(0);
    const t = totals(1_090, true);
    expect(t.grandTotalPaise % 100).toBe(0);
    expect(Math.abs(t.roundOffPaise)).toBeLessThanOrEqual(50);
  });
});

describe('goods lines', () => {
  const base = {
    branchId: '01900000-0000-7000-8000-000000000001',
    customFields: {},
    mode: 'ROAD',
    biltyDate: '2026-10-21',
    originCity: 'Rajkot',
    destinationCity: 'Delhi',
    consignor: { name: 'A' },
    consignee: { name: 'B' },
    packages: 5,
    actualWeightGrams: 10_000,
    chargeableWeightGrams: 10_000,
    rateBasis: 'FIXED',
    fixedAmountPaise: 100_000,
    paymentType: 'PAID',
    deliveryType: 'STATION',
    riskType: 'OWNER',
  };
  it('must add up to the bilty packages when every line has a count', () => {
    const ok = biltyInputSchema.safeParse({
      ...base,
      goods: [
        { description: 'Hardware', packages: 3, hsnCode: '7318' },
        { description: 'Paint', packages: 2 },
      ],
    });
    expect(ok.success).toBe(true);
    const bad = biltyInputSchema.safeParse({
      ...base,
      goods: [{ description: 'Hardware', packages: 3 }],
    });
    expect(bad.error?.issues[0]).toMatchObject({ path: ['goods'] });
    expect(
      biltyInputSchema.safeParse({ ...base, goods: [{ description: 'X', hsnCode: '12' }] }).success,
    ).toBe(false);
  });
});

describe('demurrage', () => {
  it('charges whole hours or started days after the free time', () => {
    const at = { reportedAt: '2026-10-21T08:00:00Z', loadedAt: '2026-10-22T14:30:00Z' }; // 30.5 h
    expect(calculateDemurrage({ ...at, ratePaise: 10_000, unit: 'HOUR', freeHours: 24 })).toEqual({
      amountPaise: 70_000,
      units: 7,
      waitedHours: 30.5,
    });
    expect(calculateDemurrage({ ...at, ratePaise: 100_000, unit: 'DAY', freeHours: 0 }).units).toBe(
      2,
    );
    expect(
      calculateDemurrage({ ...at, ratePaise: 100_000, unit: 'DAY', freeHours: 48 }).amountPaise,
    ).toBe(0);
  });
});
