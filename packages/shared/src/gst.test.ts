import { describe, expect, it } from 'vitest';
import { calculateGst, formatGstRate, gstinProblem, panFromGstin } from './gst';

describe('gstinProblem', () => {
  it('accepts a real GSTIN with a matching check digit', () => {
    expect(gstinProblem('24HNBPK4914G2Z4')).toBeNull();
    expect(gstinProblem('03ABCDE1234F1ZA')).toBeNull();
  });

  it('catches a single-character typo through the check digit', () => {
    expect(gstinProblem('24HNBPK4914G2Z5')).toMatch(/check digit/);
    expect(gstinProblem('24HNBPK4915G2Z4')).toMatch(/check digit/);
  });

  it('rejects the wrong length, format or state', () => {
    expect(gstinProblem('24HNBPK4914G2Z')).toMatch(/15 characters/);
    expect(gstinProblem('24hnbpk4914g2z4')).toMatch(/format/);
    expect(gstinProblem('99HNBPK4914G2Z4')).toMatch(/unknown state/);
  });

  it('extracts the PAN', () => {
    expect(panFromGstin('24HNBPK4914G2Z4')).toBe('HNBPK4914G');
  });
});

describe('calculateGst', () => {
  const base = { gstRateBps: 500, supplierStateCode: '24', originStateCode: '24' };

  it('charges CGST + SGST when a registered party is in the same state', () => {
    // Rajkot branch billing a Gujarat GSTIN: 2.5% + 2.5% on ₹4,000
    expect(
      calculateGst({ ...base, taxablePaise: 400000, billedPartyGstin: '24HNBPK4914G2Z4' }),
    ).toEqual({
      taxType: 'CGST_SGST',
      placeOfSupply: '24',
      cgstPaise: 10000,
      sgstPaise: 10000,
      utgstPaise: 0,
      igstPaise: 0,
      totalTaxPaise: 20000,
    });
  });

  it('charges IGST when a registered party is in another state', () => {
    const result = calculateGst({
      ...base,
      taxablePaise: 400000,
      billedPartyGstin: '03ABCDE1234F1ZA',
    });
    expect(result).toMatchObject({ taxType: 'IGST', placeOfSupply: '03', igstPaise: 20000 });
  });

  it('uses where the goods were handed over when the billed party has no GSTIN', () => {
    const result = calculateGst({ ...base, taxablePaise: 400000, billedPartyGstin: null });
    expect(result).toMatchObject({ taxType: 'CGST_SGST', placeOfSupply: '24' });
  });

  it('charges CGST + UTGST in a union territory without a legislature', () => {
    const result = calculateGst({
      taxablePaise: 100000,
      gstRateBps: 500,
      supplierStateCode: '04',
      originStateCode: '04',
    });
    expect(result).toMatchObject({ taxType: 'CGST_UTGST', cgstPaise: 2500, utgstPaise: 2500 });
  });

  it('uses SGST in Delhi, which has a legislature', () => {
    const result = calculateGst({
      taxablePaise: 100000,
      gstRateBps: 500,
      supplierStateCode: '07',
      originStateCode: '07',
    });
    expect(result.taxType).toBe('CGST_SGST');
  });

  it('rounds each half to the nearest paisa', () => {
    // ₹333.33 × 2.5% = 833.325 paise → 833 each
    const result = calculateGst({ ...base, taxablePaise: 33333 });
    expect(result).toMatchObject({ cgstPaise: 833, sgstPaise: 833, totalTaxPaise: 1666 });
  });

  it('charges nothing at a 0% rate', () => {
    expect(calculateGst({ ...base, gstRateBps: 0, taxablePaise: 400000 }).taxType).toBe('NONE');
  });

  it('rejects fractional paise and impossible rates', () => {
    expect(() => calculateGst({ ...base, taxablePaise: 1.5 })).toThrow();
    expect(() => calculateGst({ ...base, taxablePaise: 100, gstRateBps: 20_000 })).toThrow();
  });
});

describe('formatGstRate', () => {
  it('formats basis points as a percentage', () => {
    expect(formatGstRate(500)).toBe('5%');
    expect(formatGstRate(250)).toBe('2.5%');
    expect(formatGstRate(1800)).toBe('18%');
  });
});
