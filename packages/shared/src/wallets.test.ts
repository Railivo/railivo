import { describe, expect, it } from 'vitest';
import { agentRoom, walletAvailable, walletCanPay, walletTopUpSchema } from './wallets';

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

describe('agentRoom', () => {
  it('is the wallet plus the limit, less the cash held; no limit means none', () => {
    expect(agentRoom(0, 1_00_000, 30_000)).toBe(70_000);
    expect(agentRoom(50_000, 1_00_000, 1_40_000)).toBe(10_000);
    expect(agentRoom(0, 10_000, 20_000)).toBe(-10_000);
    expect(agentRoom(5_000, null, 1_000_000)).toBeNull();
  });
});
