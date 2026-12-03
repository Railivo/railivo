import { describe, expect, it } from 'vitest';
import {
  customDomainSchema,
  DEFAULT_PLANS,
  monthCharge,
  planInputSchema,
  previousMonth,
  signupSchema,
  tenantWalletEntrySchema,
  withinLimit,
} from './plans';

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

describe('company wallet entries', () => {
  it('needs how money came for top-ups, and a reason for adjustments', () => {
    const base = { entryDate: '2026-12-03' };
    expect(
      tenantWalletEntrySchema.safeParse({ ...base, kind: 'TOPUP', amountPaise: 500 }).success,
    ).toBe(false);
    expect(
      tenantWalletEntrySchema.safeParse({ ...base, kind: 'TOPUP', amountPaise: 500, mode: 'UPI' })
        .success,
    ).toBe(true);
    expect(
      tenantWalletEntrySchema.safeParse({ ...base, kind: 'ADJUSTMENT', amountPaise: -500 }).success,
    ).toBe(false);
    expect(
      tenantWalletEntrySchema.safeParse({
        ...base,
        kind: 'ADJUSTMENT',
        amountPaise: -500,
        note: 'Discount',
      }).success,
    ).toBe(true);
    expect(previousMonth('2027-01')).toBe('2026-12');
    expect(previousMonth('2026-12')).toBe('2026-11');
  });
});

describe('signupSchema', () => {
  const ok = {
    companyName: 'Shah Cargo',
    companyCode: 'Shah-Cargo',
    contactName: 'Ravi Shah',
    email: 'Ravi@Shah.test',
    mobile: '+91 98765 43210',
    planCode: 'starter',
  };
  it('tidies what is typed', () => {
    expect(signupSchema.parse(ok)).toMatchObject({
      companyCode: 'shah-cargo',
      email: 'ravi@shah.test',
      mobile: '9876543210',
      planCode: 'STARTER',
    });
  });
  it('refuses a bad company code or mobile', () => {
    expect(signupSchema.safeParse({ ...ok, companyCode: '1abc' }).success).toBe(false);
    expect(signupSchema.safeParse({ ...ok, companyCode: 'a b' }).success).toBe(false);
    expect(signupSchema.safeParse({ ...ok, mobile: '12345' }).success).toBe(false);
  });
});

describe('customDomainSchema', () => {
  it('takes a plain web address, and empty for none', () => {
    expect(customDomainSchema.parse({ customDomain: ' Parcel.ShahCargo.in ' }).customDomain).toBe(
      'parcel.shahcargo.in',
    );
    expect(customDomainSchema.parse({ customDomain: '' }).customDomain).toBeNull();
    expect(customDomainSchema.safeParse({ customDomain: 'https://shah.in' }).success).toBe(false);
    expect(customDomainSchema.safeParse({ customDomain: 'localhost' }).success).toBe(false);
  });
});
