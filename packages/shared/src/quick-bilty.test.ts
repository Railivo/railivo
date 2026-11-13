import { describe, expect, it } from 'vitest';
import { quickLookupKey } from './quick-bilty';

describe('quickLookupKey', () => {
  it('reads mobiles in the ways people type them', () => {
    for (const q of ['9876543210', '+91 98765 43210', '098765-43210', '919876543210']) {
      expect(quickLookupKey(q)).toEqual({ kind: 'MOBILE', value: '9876543210' });
    }
  });

  it('reads a valid GSTIN in any case and refuses anything else', () => {
    expect(quickLookupKey('03abcde1234f1za')).toEqual({ kind: 'GSTIN', value: '03ABCDE1234F1ZA' });
    expect(quickLookupKey('03ABCDE1234F1ZB')).toBeNull(); // wrong check digit
    expect(quickLookupKey('12345')).toBeNull();
    expect(quickLookupKey('Ramesh')).toBeNull();
  });
});
