import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NUMBER_TEMPLATE,
  financialYear,
  formatBiltyNumber,
  numberTemplateProblems,
} from './numbering';

describe('financialYear', () => {
  it.each([
    ['2026-04-01', '26-27'],
    ['2026-10-18', '26-27'],
    ['2027-03-31', '26-27'],
    ['2027-04-01', '27-28'],
    ['2099-12-31', '99-00'],
  ])('%s is in FY %s', (date, fy) => {
    expect(financialYear(date)).toBe(fy);
  });
});

describe('formatBiltyNumber', () => {
  it('builds the default format', () => {
    expect(
      formatBiltyNumber(DEFAULT_NUMBER_TEMPLATE, {
        tenant: 'NL',
        branch: 'RJT',
        mode: 'RAIL',
        fy: '26-27',
        seq: 1,
        padding: 4,
      }),
    ).toBe('NL/RJT/RAIL/26-27/0001');
  });

  it('never cuts long sequence numbers', () => {
    expect(
      formatBiltyNumber('{BRANCH}-{SEQ}', {
        tenant: 'NL',
        branch: 'RJT',
        mode: 'RAIL',
        fy: '26-27',
        seq: 123456,
        padding: 4,
      }),
    ).toBe('RJT-123456');
  });
});

describe('numberTemplateProblems', () => {
  it('accepts the default without warnings', () => {
    expect(numberTemplateProblems(DEFAULT_NUMBER_TEMPLATE)).toEqual({ errors: [], warnings: [] });
  });

  it('requires {SEQ} and known placeholders', () => {
    expect(numberTemplateProblems('{TENANT}/{YEAR}').errors).toEqual([
      'The format must include {SEQ}, the running number.',
      'Unknown placeholder {YEAR}.',
    ]);
  });

  it('warns when the year is left out', () => {
    const { errors, warnings } = numberTemplateProblems('{TENANT}/{BRANCH}/{MODE}/{SEQ}');
    expect(errors).toEqual([]);
    expect(warnings[0]).toMatch(/repeat/);
  });
});
