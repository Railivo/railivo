import { describe, expect, it } from 'vitest';
import { compileFormula, FormulaError, runFormula } from './formula';

describe('formulas', () => {
  it('does arithmetic with the usual order of operations', () => {
    expect(runFormula('2 + 3 * 4', {})).toBe(14);
    expect(runFormula('(2 + 3) * 4', {})).toBe(20);
    expect(runFormula('-packages + 10', { packages: 4 })).toBe(6);
    expect(runFormula('10 / 0', {})).toBe(0);
  });

  it('uses field values and functions', () => {
    const scope = { declared_value: 80000, packages: 12 };
    expect(runFormula('max(50, round(declared_value * 0.002, 2))', scope)).toBe(160);
    expect(runFormula('max(50, declared_value * 0.0002)', scope)).toBe(50);
    expect(runFormula('if(packages > 10, packages * 5, 50)', scope)).toBe(60);
    expect(runFormula('ceil(7.1) + floor(7.9) + abs(-1)', {})).toBe(16);
  });

  it('compares text and combines conditions', () => {
    const scope = { mode: 'AIR', payment_type: 'TBB', declared_value: 60000 };
    expect(runFormula("mode == 'AIR' and declared_value >= 50000", scope)).toBe(true);
    expect(runFormula("mode = 'RAIL' or payment_type != 'PAID'", scope)).toBe(true);
    expect(runFormula('not (declared_value > 100000)', scope)).toBe(true);
  });

  it('treats missing values as empty and lists the names used', () => {
    expect(runFormula('missing_field * 2', {})).toBe(0);
    expect(compileFormula('max(a, b * 2)').names.sort()).toEqual(['a', 'b']);
  });

  it('refuses anything that is not a formula, with a plain message', () => {
    expect(() => compileFormula('process.exit()')).toThrow(FormulaError);
    expect(() => compileFormula('max(1, 2')).toThrow(/not closed/);
    expect(() => compileFormula('sum(1)')).toThrow(/Unknown function/);
    expect(() => compileFormula('if(1, 2)')).toThrow(/three parts/);
    expect(runFormula('2 +', {})).toBeNull();
  });
});
