import { describe, expect, it } from 'vitest';
import {
  billedPartyRole,
  biltyInputSchema,
  branchInputSchema,
  calculateBiltyTotals,
  companyProfileSchema,
} from './bilty';

const RJT_GSTIN = '24HNBPK4914G2Z4';
const PUNJAB_GSTIN = '03ABCDE1234F1ZA';

describe('billedPartyRole', () => {
  it('bills the consignor when Paid, the consignee when To Pay', () => {
    expect(billedPartyRole('PAID')).toBe('CONSIGNOR');
    expect(billedPartyRole('TO_PAY')).toBe('CONSIGNEE');
  });

  it('bills the chosen credit customer for TBB', () => {
    expect(billedPartyRole('TBB', 'CONSIGNEE')).toBe('CONSIGNEE');
    expect(billedPartyRole('TBB', 'CONSIGNOR')).toBe('CONSIGNOR');
  });
});

describe('calculateBiltyTotals', () => {
  const rajkot = { gstRateBps: 500, supplierStateCode: '24', originStateCode: '24' };

  it('matches a Paid bilty billed within Gujarat', () => {
    // Freight ₹4,000 + hamali ₹200 = ₹4,200; CGST 2.5% ₹105 + SGST 2.5% ₹105
    const totals = calculateBiltyTotals({
      ...rajkot,
      freightPaise: 400000,
      chargesPaise: [20000],
      advancePaise: 100000,
      billedPartyGstin: RJT_GSTIN,
    });
    expect(totals).toMatchObject({
      taxType: 'CGST_SGST',
      subtotalPaise: 420000,
      cgstPaise: 10500,
      sgstPaise: 10500,
      grandTotalPaise: 441000,
      balancePaise: 341000,
    });
  });

  it('charges IGST for a To Pay bilty to a registered consignee in Punjab', () => {
    const totals = calculateBiltyTotals({
      ...rajkot,
      freightPaise: 400000,
      chargesPaise: [],
      advancePaise: 0,
      billedPartyGstin: PUNJAB_GSTIN,
    });
    expect(totals).toMatchObject({ taxType: 'IGST', igstPaise: 20000, grandTotalPaise: 420000 });
  });

  it('refuses an advance larger than the total', () => {
    expect(() =>
      calculateBiltyTotals({ ...rajkot, freightPaise: 1000, chargesPaise: [], advancePaise: 5000 }),
    ).toThrow(/Advance/);
  });
});

describe('biltyInputSchema', () => {
  const valid = {
    branchId: '0198f000-0000-7000-8000-000000000001',
    mode: 'RAIL',
    biltyDate: '2026-10-18',
    originStationId: '0198f000-0000-7000-8000-000000000002',
    destinationStationId: '0198f000-0000-7000-8000-000000000003',
    consignor: { name: 'Punjab Steel', gstin: '' },
    consignee: { name: 'Punjab Steel (Ship to)', gstin: ' 03abcde1234f1za ' },
    packages: '10',
    actualWeightGrams: 350000,
    chargeableWeightGrams: 350000,
    rateBasis: 'PER_KG',
    paymentType: 'TO_PAY',
    deliveryType: 'DOOR',
    riskType: 'OWNER',
  };

  it('accepts a minimal rail bilty and cleans up GSTINs', () => {
    const result = biltyInputSchema.parse(valid);
    expect(result.consignee.gstin).toBe(PUNJAB_GSTIN);
    expect(result.consignor.gstin).toBeUndefined();
    expect(result.packages).toBe(10);
  });

  it('requires stations for rail and cities for road', () => {
    const rail = biltyInputSchema.safeParse({ ...valid, originStationId: '' });
    expect(rail.error?.issues[0]?.path).toEqual(['originStationId']);
    const road = biltyInputSchema.safeParse({ ...valid, mode: 'ROAD', ratePerKgPaise: 500 });
    expect(road.error?.issues.map((i) => i.path[0])).toEqual(['originCity', 'destinationCity']);
  });

  it('needs a fixed amount, a billed party for TBB, and chargeable ≥ actual', () => {
    const result = biltyInputSchema.safeParse({
      ...valid,
      rateBasis: 'FIXED',
      paymentType: 'TBB',
      chargeableWeightGrams: 1000,
    });
    expect(result.error?.issues.map((i) => i.path[0]).sort()).toEqual([
      'billTo',
      'chargeableWeightGrams',
      'fixedAmountPaise',
    ]);
  });

  it('rejects a GSTIN with a typo', () => {
    const result = biltyInputSchema.safeParse({
      ...valid,
      consignee: { name: 'X', gstin: '03ABCDE1234F1ZB' },
    });
    expect(result.error?.issues[0]?.message).toMatch(/check digit/);
  });
});

describe('settings schemas', () => {
  it("rejects a branch GSTIN from a different state than the branch's", () => {
    const result = branchInputSchema.safeParse({
      code: 'rjt',
      name: 'Rajkot',
      city: 'Rajkot',
      stateCode: '27',
      gstin: RJT_GSTIN,
    });
    expect(result.error?.issues[0]?.message).toMatch(/registered in Gujarat/);
  });

  it('requires {SEQ} in the numbering format', () => {
    const result = companyProfileSchema.safeParse({
      legalName: 'Naad Logistics',
      tenantCode: 'nl',
      numberTemplate: '{TENANT}/{BRANCH}',
      sequencePadding: 4,
      printCopies: ['Shipper'],
      ewayBillThresholdPaise: 0,
    });
    expect(result.error?.issues[0]?.path).toEqual(['numberTemplate']);
  });
});
