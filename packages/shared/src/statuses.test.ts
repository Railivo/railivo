import { describe, expect, it } from 'vitest';
import { canTransition, SHIPMENT_STATUSES } from './statuses';

describe('canTransition', () => {
  it('follows the pickup path', () => {
    expect(canTransition('CONFIRMED', 'PICKUP_ASSIGNED')).toBe(true);
    expect(canTransition('PICKUP_ASSIGNED', 'PICKED_UP')).toBe(true);
    expect(canTransition('PICKED_UP', 'RECEIVED_AT_ORIGIN')).toBe(true);
  });

  it('lets a bilty be cancelled before it is loaded, not after', () => {
    expect(canTransition('LR_GENERATED', 'CANCELLED')).toBe(true);
    expect(canTransition('IN_TRANSIT', 'CANCELLED')).toBe(false);
  });

  it('refuses skipping steps', () => {
    expect(canTransition('LR_GENERATED', 'DELIVERED')).toBe(false);
    expect(canTransition('CONFIRMED', 'IN_TRANSIT')).toBe(false);
  });

  it('never leaves a final status', () => {
    for (const to of SHIPMENT_STATUSES) {
      expect(canTransition('DELIVERED', to)).toBe(false);
      expect(canTransition('CANCELLED', to)).toBe(false);
    }
  });

  it('resumes from hold only to where it was held', () => {
    expect(canTransition('ON_HOLD', 'LR_GENERATED', 'LR_GENERATED')).toBe(true);
    expect(canTransition('ON_HOLD', 'IN_TRANSIT', 'LR_GENERATED')).toBe(false);
    expect(canTransition('ON_HOLD', 'CANCELLED')).toBe(true);
  });
});
