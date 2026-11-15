import { describe, expect, it } from 'vitest';
import { approvalDecisionSchema, belowFloor, overCreditLimit } from './approvals';

describe('approvals', () => {
  it('flags a freight more than the floor below the rate master', () => {
    // Master ₹1,000; a 10% floor allows down to ₹900.
    expect(belowFloor(90_000, 100_000, 10)).toBeNull();
    expect(belowFloor(89_999, 100_000, 10)).toEqual({
      freightPaise: 89_999,
      masterFreightPaise: 100_000,
      discountPercent: 10,
      floorPercent: 10,
    });
    expect(belowFloor(50_000, 100_000, 10)?.discountPercent).toBe(50);
    // No floor, or no master price: nothing to approve.
    expect(belowFloor(1, 100_000, null)).toBeNull();
    expect(belowFloor(1, null, 10)).toBeNull();
  });

  it('needs a reason to reject', () => {
    expect(approvalDecisionSchema.safeParse({ approve: true }).success).toBe(true);
    expect(approvalDecisionSchema.safeParse({ approve: false }).success).toBe(false);
    expect(approvalDecisionSchema.safeParse({ approve: false, note: 'Too low' }).success).toBe(
      true,
    );
  });
});

describe('overCreditLimit', () => {
  const base = { partyName: 'Shah', limitPaise: 50_000, owedPaise: 30_000 };
  it('flags a bilty only when it takes the customer past their limit', () => {
    expect(overCreditLimit({ ...base, biltyPaise: 20_000 })).toBeNull();
    expect(overCreditLimit({ ...base, biltyPaise: 20_001 })).toEqual({
      ...base,
      biltyPaise: 20_001,
    });
    expect(overCreditLimit({ ...base, limitPaise: null, biltyPaise: 1_000_000 })).toBeNull();
    expect(overCreditLimit({ ...base, owedPaise: 90_000, biltyPaise: 0 })).toBeNull();
  });
});
