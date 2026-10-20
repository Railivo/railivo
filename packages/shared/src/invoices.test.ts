import { describe, expect, it } from 'vitest';
import { invoiceStatusFor } from './invoices';

describe('invoiceStatusFor', () => {
  it('follows what is received against what is billed', () => {
    expect(invoiceStatusFor(10_000, 0)).toBe('ISSUED');
    expect(invoiceStatusFor(10_000, 4_000)).toBe('PART_PAID');
    expect(invoiceStatusFor(10_000, 10_000)).toBe('PAID');
  });

  it('treats a bill for bilties already paid as paid', () => {
    expect(invoiceStatusFor(0, 0)).toBe('PAID');
  });
});
