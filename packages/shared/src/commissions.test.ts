import { describe, expect, it } from 'vitest';
import {
  commissionAmount,
  commissionMonth,
  commissionRateText,
  commissionRuleInputSchema,
  pickCommissionRule,
} from './commissions';

const bilty = { freightPaise: 60_000, chargeableWeightGrams: 30_500, packages: 3 };

describe('commissionAmount', () => {
  it('works out each of the four kinds', () => {
    expect(commissionAmount('PERCENT_OF_FREIGHT', 250, bilty)).toBe(1_500);
    expect(commissionAmount('PER_KG', 150, bilty)).toBe(4_575);
    expect(commissionAmount('PER_PACKAGE', 500, bilty)).toBe(1_500);
    expect(commissionAmount('PER_BILTY', 2_000, bilty)).toBe(2_000);
  });

  it('says the rate in words', () => {
    expect(commissionRateText('PERCENT_OF_FREIGHT', 250)).toBe('2.5% of freight');
    expect(commissionRateText('PER_KG', 150)).toBe('₹1.50 per kg');
  });
});

describe('pickCommissionRule', () => {
  const rule = (id: string, earnerId: string | null, partyId: string | null, day = 1) => ({
    id,
    earner: 'DESTINATION_AGENT',
    earnerId,
    partyId,
    isActive: true,
    createdAt: new Date(2026, 0, day),
  });
  const who = { earner: 'DESTINATION_AGENT' as const, earnerId: 'a1', partyId: 'p1' };

  it('prefers the named person, then the named customer, then the general rule', () => {
    const all = rule('all', null, null);
    const customer = rule('customer', null, 'p1');
    const agent = rule('agent', 'a1', null);
    const both = rule('both', 'a1', 'p1');
    expect(pickCommissionRule([all, customer, agent, both], who)?.id).toBe('both');
    expect(pickCommissionRule([all, customer, agent], who)?.id).toBe('agent');
    expect(pickCommissionRule([all, customer], who)?.id).toBe('customer');
    expect(pickCommissionRule([all], who)?.id).toBe('all');
  });

  it('skips rules for someone else, another customer, another role, or switched off', () => {
    expect(pickCommissionRule([rule('x', 'a2', null)], who)).toBeNull();
    expect(pickCommissionRule([rule('x', null, 'p2')], who)).toBeNull();
    expect(pickCommissionRule([{ ...rule('x', null, null), earner: 'STAFF' }], who)).toBeNull();
    expect(pickCommissionRule([{ ...rule('x', null, null), isActive: false }], who)).toBeNull();
  });

  it('takes the newest of two equally specific rules', () => {
    expect(
      pickCommissionRule([rule('old', null, null, 1), rule('new', null, null, 5)], who)?.id,
    ).toBe('new');
  });
});

describe('commissionRuleInputSchema', () => {
  it('needs a rate, and at most 100%', () => {
    const base = { name: 'Agents', earner: 'DESTINATION_AGENT', basis: 'PERCENT_OF_FREIGHT' };
    expect(commissionRuleInputSchema.safeParse({ ...base, value: 0 }).success).toBe(false);
    expect(commissionRuleInputSchema.safeParse({ ...base, value: 10_001 }).success).toBe(false);
    expect(
      commissionRuleInputSchema.safeParse({ ...base, value: 250, earnerId: '' }).data,
    ).toMatchObject({ value: 250, isActive: true, earnerId: undefined });
  });
});

describe('commissionMonth', () => {
  it('keeps a valid month and otherwise uses the current one in India', () => {
    expect(commissionMonth('2026-11')).toBe('2026-11');
    // 31 Oct 20:00 UTC is already 1 Nov in India.
    const late = new Date('2026-10-31T20:00:00Z');
    expect(commissionMonth(undefined, late)).toBe('2026-11');
    expect(commissionMonth('2026-13', late)).toBe('2026-11');
    expect(commissionMonth('x', late)).toBe('2026-11');
  });
});
