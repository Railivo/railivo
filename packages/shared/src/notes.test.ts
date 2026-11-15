import { describe, expect, it } from 'vitest';
import { calculateNoteTax, noteEffectPaise, noteTaxableForTotal } from './notes';

describe('calculateNoteTax', () => {
  it('splits GST like the bilty: same state is CGST + SGST', () => {
    expect(
      calculateNoteTax({
        taxablePaise: 10_000,
        gstRateBps: 500,
        supplierStateCode: '24',
        placeOfSupply: '24',
      }),
    ).toEqual({
      taxablePaise: 10_000,
      cgstPaise: 250,
      sgstPaise: 250,
      utgstPaise: 0,
      igstPaise: 0,
      totalTaxPaise: 500,
      totalPaise: 10_500,
    });
  });

  it('uses IGST when the bilty was supplied to another state', () => {
    const tax = calculateNoteTax({
      taxablePaise: 10_000,
      gstRateBps: 1200,
      supplierStateCode: '24',
      placeOfSupply: '19',
    });
    expect(tax).toMatchObject({ igstPaise: 1200, cgstPaise: 0, totalPaise: 11_200 });
  });

  it('has no tax when the bilty had none', () => {
    expect(
      calculateNoteTax({
        taxablePaise: 10_000,
        gstRateBps: 0,
        supplierStateCode: '24',
        placeOfSupply: '24',
      }).totalPaise,
    ).toBe(10_000);
  });
});

describe('noteEffectPaise', () => {
  it('lowers the amount owed for a credit note and raises it for a debit note', () => {
    expect(noteEffectPaise('CREDIT', 500)).toBe(-500);
    expect(noteEffectPaise('DEBIT', 500)).toBe(500);
  });
});

describe('noteTaxableForTotal', () => {
  it('finds the amount before GST whose note totals the settled amount', () => {
    const base = { gstRateBps: 500, supplierStateCode: '24', placeOfSupply: '24' };
    for (const totalPaise of [21_000, 63_000, 100, 99_999, 12_345]) {
      const taxablePaise = noteTaxableForTotal({ ...base, totalPaise });
      const total = calculateNoteTax({ ...base, taxablePaise }).totalPaise;
      expect(total).toBeLessThanOrEqual(totalPaise);
      expect(totalPaise - total).toBeLessThanOrEqual(1);
    }
    expect(noteTaxableForTotal({ ...base, totalPaise: 21_000 })).toBe(20_000);
  });
});
