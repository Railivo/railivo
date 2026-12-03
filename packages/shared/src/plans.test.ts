import { describe, expect, it } from 'vitest';
import { DEFAULT_PLANS, monthCharge, planInputSchema, withinLimit } from './plans';

describe('plans', () => {
  it('charges the fee, plus each bilty beyond those included', () => {
    const plan = { monthlyFeePaise: 2_999_00, includedBilties: 300, extraBiltyPaise: 5_00 };
    expect(monthCharge(plan, 120)).toEqual({
      feePaise: 2_999_00,
      extraBilties: 0,
      usagePaise: 0,
      totalPaise: 2_999_00,
    });
    expect(monthCharge(plan, 340)).toMatchObject({
      extraBilties: 40,
      totalPaise: 2_999_00 + 200_00,
    });
  });

  it('allows one more only below the limit; no limit allows any', () => {
    expect(withinLimit(5, 4)).toBe(true);
    expect(withinLimit(5, 5)).toBe(false);
    expect(withinLimit(null, 1_000)).toBe(true);
  });

  it('starts with three valid plans', () => {
    expect(DEFAULT_PLANS.map((p) => p.code)).toEqual(['STARTER', 'BUSINESS', 'ENTERPRISE']);
    for (const p of DEFAULT_PLANS) expect(planInputSchema.safeParse(p).success).toBe(true);
    expect(planInputSchema.safeParse({ ...DEFAULT_PLANS[0], code: 'bad code' }).success).toBe(
      false,
    );
  });
});
