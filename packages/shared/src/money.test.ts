import { describe, expect, it } from 'vitest';
import { amountInWords, formatInr, paiseToRupeesInput, rupeesToPaise } from './money';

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

describe('paiseToRupeesInput', () => {
  it.each([
    [2500, '25'],
    [1250, '12.50'],
    [1205, '12.05'],
    [5, '0.05'],
    [0, '0'],
  ])('shows %i paise as "%s"', (paise, expected) => {
    expect(paiseToRupeesInput(paise)).toBe(expected);
  });

  it('round-trips with rupeesToPaise', () => {
    for (const paise of [0, 1, 99, 100, 1250, 123456]) {
      expect(rupeesToPaise(paiseToRupeesInput(paise))).toBe(paise);
    }
  });
});

describe('amountInWords', () => {
  it.each([
    [0, 'Rupees Zero Only'],
    [400000, 'Rupees Four Thousand Only'],
    [441050, 'Rupees Four Thousand Four Hundred Ten and Fifty Paise Only'],
    [12500000, 'Rupees One Lakh Twenty Five Thousand Only'],
    [
      1234567800,
      'Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Only',
    ],
    [1900, 'Rupees Nineteen Only'],
    [10100, 'Rupees One Hundred One Only'],
  ])('%i paise → %s', (paise, words) => {
    expect(amountInWords(paise)).toBe(words);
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
