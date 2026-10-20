import { describe, expect, it } from 'vitest';
import {
  allocateOldestFirst,
  currentPeriod,
  loadingChargeInputSchema,
  previousPeriod,
} from './loading-charges';

const id = '01900000-0000-7000-8000-000000000001';

describe('loading charges', () => {
  it('belong to exactly one load or one dispatch', () => {
    const base = {
      agentId: id,
      type: 'Labour / hamali',
      amountPaise: 50000,
      chargedOn: '2026-10-20',
    };
    expect(loadingChargeInputSchema.safeParse({ ...base, loadId: id }).success).toBe(true);
    expect(loadingChargeInputSchema.safeParse({ ...base, dispatchId: id }).success).toBe(true);
    expect(loadingChargeInputSchema.safeParse(base).success).toBe(false);
    expect(
      loadingChargeInputSchema.safeParse({ ...base, loadId: id, dispatchId: id }).success,
    ).toBe(false);
  });

  it('settles the oldest charges first, part-paying the last one', () => {
    const out = allocateOldestFirst(
      [
        { id: 'a', owedPaise: 300 },
        { id: 'b', owedPaise: 500 },
        { id: 'c', owedPaise: 200 },
      ],
      600,
    );
    expect([...out]).toEqual([
      ['a', 300],
      ['b', 300],
    ]);
  });

  it('works out weekly (Monday to Sunday) and monthly periods', () => {
    expect(currentPeriod('WEEKLY', '2026-10-21')).toEqual({ from: '2026-10-19', to: '2026-10-25' });
    expect(currentPeriod('WEEKLY', '2026-10-25')).toEqual({ from: '2026-10-19', to: '2026-10-25' });
    expect(currentPeriod('MONTHLY', '2026-02-10')).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
    });
    expect(previousPeriod('WEEKLY', { from: '2026-10-19' })).toEqual({
      from: '2026-10-12',
      to: '2026-10-18',
    });
    expect(previousPeriod('MONTHLY', { from: '2026-03-01' })).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
    });
  });
});
