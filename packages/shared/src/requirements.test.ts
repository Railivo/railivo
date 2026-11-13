import { describe, expect, it } from 'vitest';
import { canMoveRequirement, requirementInputSchema } from './requirements';

const base = {
  customerName: 'Patel Traders',
  customerMobile: '98765 43210',
  originCity: 'Rajkot',
  destinationCity: 'Kolkata',
};

describe('requirements', () => {
  it('needs a route, a way to reach the customer, and an address for a pickup', () => {
    expect(requirementInputSchema.safeParse(base).success).toBe(true);
    const issues = (v: object) =>
      requirementInputSchema.safeParse(v).error?.issues.map((i) => i.path.join('.')) ?? [];
    expect(issues({ ...base, originCity: '' })).toEqual(['originStationId']);
    expect(issues({ ...base, customerMobile: '', customerEmail: '' })).toEqual(['customerMobile']);
    expect(issues({ ...base, customerMobile: '12345' })).toEqual(['customerMobile']);
    expect(issues({ ...base, pickup: true })).toEqual(['pickupAddress']);
  });

  it('allows only the planned moves: booked is final, declined can reopen', () => {
    expect(canMoveRequirement('NEW', 'ASSIGNED')).toBe(true);
    expect(canMoveRequirement('ASSIGNED', 'ASSIGNED')).toBe(true);
    expect(canMoveRequirement('ASSIGNED', 'BOOKED')).toBe(true);
    expect(canMoveRequirement('BOOKED', 'NEW')).toBe(false);
    expect(canMoveRequirement('BOOKED', 'DECLINED')).toBe(false);
    expect(canMoveRequirement('DECLINED', 'ASSIGNED')).toBe(false);
    expect(canMoveRequirement('DECLINED', 'NEW')).toBe(true);
  });
});
