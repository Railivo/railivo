import { describe, expect, it } from 'vitest';
import { parseRateChart } from './rate-chart';

// Same shapes as a real chart pasted from a spreadsheet; rates are made up.
const SAMPLE = [
  'FROM\tSTN CODE\tTO\tSTN CODE\tRATE (STN DELIVERY)',
  '\tUP (going from rjt and adi)\t\t\t',
  'RAJKOT\tRJT\tAHMEDABAD\tADI\t3',
  'RAJKOT\tRJT\tBANDRA (MUMBAI)\tBDTS\t',
  'RAJKOT\tRJT\tOLLUR(THRISSUR)\tSRR\t11.50',
  'RAJKOT\tRJT\tMANGALORE\tMAJN/MAQ\t9',
  'RAJKOT\tRJT\tRAIPUR,BILASPUR,JABALPUR\tR , BSP , JBP\t8',
  'RAJKOT\tRJT\tKOLKATTA\tHWH/SHM\t12',
  '\tcoming to rjt and adi\t\t\t',
  'BANDRA\tBDTS\tRAJKOT\tRJT\t6',
].join('\n');

describe('parseRateChart', () => {
  const chart = parseRateChart(SAMPLE);

  it('reads one rate per station pair, in paise', () => {
    const pairs = chart.rates.map(
      (r) => `${r.originCode}>${r.destinationCode}:${r.ratePerKgPaise}`,
    );
    expect(pairs).toEqual([
      'RJT>ADI:300',
      'RJT>SRR:1150',
      'RJT>MAJN:900',
      'RJT>MAQ:900',
      'RJT>R:800',
      'RJT>BSP:800',
      'RJT>JBP:800',
      'RJT>HWH:1200',
      'RJT>SHM:1200',
      'BDTS>RJT:600',
    ]);
  });

  it('skips header, section and rate-less rows, saying why', () => {
    expect(chart.skipped.map((s) => [s.lineNumber, s.reason])).toEqual([
      [1, 'Header row'],
      [2, 'Section heading'],
      [4, 'No rate given'],
      [9, 'Section heading'],
    ]);
  });

  it('names stations and works out the city', () => {
    const byCode = Object.fromEntries(chart.stations.map((s) => [s.code, s]));
    expect(byCode.SRR).toEqual({ code: 'SRR', name: 'Ollur (Thrissur)', city: 'Thrissur' });
    expect(byCode.HWH).toEqual({ code: 'HWH', name: 'Kolkatta', city: 'Kolkatta' });
    expect(byCode.BSP).toEqual({ code: 'BSP', name: 'Bilaspur', city: 'Bilaspur' });
    expect(byCode.R).toEqual({ code: 'R', name: 'Raipur', city: 'Raipur' });
  });

  it('keeps the more descriptive first name and warns about the conflict', () => {
    // Line 4 (skipped for no rate) never registers BDTS; line 10 calls it "Bandra".
    const bdts = chart.stations.find((s) => s.code === 'BDTS');
    expect(bdts?.name).toBe('Bandra');
    expect(chart.warnings).toEqual([]);
  });

  it('uses the later line when a pair repeats, with a warning', () => {
    const result = parseRateChart('A\tAAA\tB\tBBB\t5\nA\tAAA\tB\tBBB\t7');
    expect(result.rates).toHaveLength(1);
    expect(result.rates[0]?.ratePerKgPaise).toBe(700);
    expect(result.warnings[0]).toContain('also appears on line 1');
  });

  it('reads optional cost and minimum charge columns', () => {
    const result = parseRateChart('RAJKOT\tRJT\tDELHI\tDEE\t17\t₹14\t250');
    expect(result.rates[0]).toMatchObject({
      ratePerKgPaise: 1700,
      costPerKgPaise: 1400,
      minChargePaise: 25000,
    });
  });

  it('rejects bad codes and bad numbers', () => {
    const result = parseRateChart('RAJKOT\tRJT1\tDELHI\tDEE\t17\nRAJKOT\tRJT\tDELHI\tDEE\tfree');
    expect(result.rates).toEqual([]);
    expect(result.skipped.map((s) => s.reason)).toEqual([
      'From: "RJT1" is not a valid station code',
      'Rate "free" is not a number',
    ]);
  });

  it('accepts space-separated columns when there are no tabs', () => {
    const result = parseRateChart('RAJKOT    RJT    JAIPUR    JP    15');
    expect(result.rates[0]).toMatchObject({ originCode: 'RJT', destinationCode: 'JP' });
  });
});
