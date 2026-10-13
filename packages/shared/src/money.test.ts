import { describe, expect, it } from 'vitest';
import { formatInr, rupeesToPaise } from './money';

describe('rupeesToPaise', () => {
  it.each([
    ['0', 0],
    ['1', 100],
    ['1250', 125000],
    ['1250.5', 125050],
    ['1250.50', 125050],
    ['0.01', 1],
    [' 99.99 ', 9999],
  ])('parses %s as %i paise', (input, expected) => {
    expect(rupeesToPaise(input)).toBe(expected);
  });

  it.each(['', '-1', '1.234', 'abc', '1,000', '.5'])('rejects %s', (input) => {
    expect(() => rupeesToPaise(input)).toThrow();
  });
});

describe('formatInr', () => {
  it('formats with Indian digit grouping', () => {
    expect(formatInr(12345678900)).toBe('₹12,34,56,789.00');
  });

  it('rejects fractional paise', () => {
    expect(() => formatInr(10.5)).toThrow();
  });
});
