import { describe, expect, it } from 'vitest';
import { balanceSide, voucherInputSchema, voucherProblem, voucherTotals } from './accounts';

const L = '01a15afd-a1ba-77e3-be66-bf2b3ea84681';
const M = '01a15afd-a1ba-77e3-be66-bf2b3ea84682';

describe('vouchers', () => {
  it('must balance, and each line is one side only', () => {
    expect(
      voucherTotals([
        { debitPaise: 500, creditPaise: 0 },
        { debitPaise: 0, creditPaise: 500 },
      ]),
    ).toEqual({ debit: 500, credit: 500, balanced: true });
    const base = { type: 'JOURNAL', date: '2026-10-22', narration: 'Correction' };
    expect(
      voucherInputSchema.safeParse({
        ...base,
        lines: [
          { ledgerId: L, debitPaise: 500 },
          { ledgerId: M, creditPaise: 400 },
        ],
      }).success,
    ).toBe(false);
    expect(
      voucherInputSchema.safeParse({
        ...base,
        lines: [
          { ledgerId: L, debitPaise: 500, creditPaise: 500 },
          { ledgerId: M, creditPaise: 0 },
        ],
      }).success,
    ).toBe(false);
  });

  it('follows the rules of each type', () => {
    const line = (group: string, side: 'dr' | 'cr') => ({
      group: group as 'CASH',
      debitPaise: side === 'dr' ? 100 : 0,
      creditPaise: side === 'cr' ? 100 : 0,
    });
    expect(voucherProblem('RECEIPT', [line('BANK', 'dr'), line('CUSTOMER', 'cr')])).toBeNull();
    expect(voucherProblem('RECEIPT', [line('CUSTOMER', 'dr'), line('BANK', 'cr')])).toMatch(/into/);
    expect(voucherProblem('PAYMENT', [line('SUPPLIER', 'dr'), line('CASH', 'cr')])).toBeNull();
    expect(voucherProblem('PAYMENT', [line('BANK', 'dr'), line('CASH', 'cr')])).toMatch(/contra/);
    expect(
      voucherProblem('EXPENSE', [line('INDIRECT_EXPENSE', 'dr'), line('CASH', 'cr')]),
    ).toBeNull();
    expect(voucherProblem('EXPENSE', [line('SUPPLIER', 'dr'), line('CASH', 'cr')])).toMatch(/head/);
    expect(
      voucherProblem('INCOME', [line('BANK', 'dr'), line('INDIRECT_INCOME', 'cr')]),
    ).toBeNull();
    expect(voucherProblem('CONTRA', [line('BANK', 'dr'), line('CASH', 'cr')])).toBeNull();
    expect(voucherProblem('CONTRA', [line('BANK', 'dr'), line('CUSTOMER', 'cr')])).toMatch(
      /between cash and bank/,
    );
  });

  it('names the side of a balance', () => {
    expect([balanceSide(5), balanceSide(-5), balanceSide(0)]).toEqual(['Dr', 'Cr', '']);
  });
});
