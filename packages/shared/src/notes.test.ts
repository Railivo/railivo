import { describe, expect, it } from 'vitest';
import { calculateNoteTax, noteEffectPaise } from './notes';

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
