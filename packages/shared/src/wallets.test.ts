import { describe, expect, it } from 'vitest';
import { walletAvailable, walletCanPay, walletTopUpSchema } from './wallets';

describe('wallets', () => {
  it('can spend the balance plus the credit allowed, and no more', () => {
    expect(walletAvailable(5_000, null)).toBe(5_000);
    expect(walletAvailable(-2_000, 10_000)).toBe(8_000);
    expect(walletCanPay(5_000, null, 5_000)).toBe(true);
    expect(walletCanPay(5_000, null, 5_001)).toBe(false);
    expect(walletCanPay(0, 3_000, 3_000)).toBe(true);
    expect(walletCanPay(-1_000, 3_000, 2_001)).toBe(false);
  });

  it('needs an amount, a date and how the money came', () => {
    const base = {
      holder: 'AGENT',
      holderId: '00000000-0000-4000-8000-000000000001',
      entryDate: '2026-12-03',
      mode: 'UPI',
    };
    expect(walletTopUpSchema.safeParse({ ...base, amountPaise: 0 }).success).toBe(false);
    expect(walletTopUpSchema.parse({ ...base, amountPaise: 100, reference: ' ' })).toMatchObject({
      kind: 'TOPUP',
      reference: undefined,
    });
  });
});
