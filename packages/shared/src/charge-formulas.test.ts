import { describe, expect, it } from 'vitest';
import { applyChargeRules, type ChargeRule, chargeAmount } from './charge-formulas';

const rule = (r: Partial<ChargeRule>): ChargeRule => ({
  id: r.name ?? 'x',
  name: 'x',
  isActive: true,
  formula: null,
  defaultAmountPaise: null,
  applyWhen: null,
  autoApply: false,
  minAmountPaise: null,
  maxAmountPaise: null,
  allowOverride: true,
  ...r,
});

const scope = {
  packages: 4,
  declared_value: 10_000,
  delivery_type: 'STATION',
  freight: 1000,
};

describe('formula charges', () => {
  it('works out amounts in rupees, within the minimum and maximum', () => {
    expect(chargeAmount(rule({ formula: '5 * packages' }), scope)).toBe(2_000);
    // 0.2% of ₹10,000 is ₹20, raised to the ₹50 minimum.
    expect(
      chargeAmount(rule({ formula: 'declared_value * 0.002', minAmountPaise: 5_000 }), scope),
    ).toBe(5_000);
    expect(chargeAmount(rule({ formula: 'freight * 0.5', maxAmountPaise: 30_000 }), scope)).toBe(
      30_000,
    );
    expect(chargeAmount(rule({ defaultAmountPaise: 10_000 }), scope)).toBe(10_000);
  });

  it('adds automatic charges when their condition holds, and drops them when it stops', () => {
    const hamali = rule({ name: 'Hamali', formula: '5 * packages', autoApply: true });
    const door = rule({
      name: 'Door delivery',
      defaultAmountPaise: 10_000,
      autoApply: true,
      applyWhen: "delivery_type = 'DOOR'",
    });
    const atStation = applyChargeRules([], [hamali, door], scope);
    expect(atStation.map((l) => [l.name, l.amountPaise])).toEqual([['Hamali', 2_000]]);
    const atDoor = applyChargeRules(atStation, [hamali, door], { ...scope, delivery_type: 'DOOR' });
    expect(atDoor.map((l) => [l.name, l.amountPaise])).toEqual([
      ['Hamali', 2_000],
      ['Door delivery', 10_000],
    ]);
    // Back to station: door delivery drops off; hamali follows the packages.
    expect(
      applyChargeRules(atDoor, [hamali, door], { ...scope, packages: 6 }).map((l) => [
        l.name,
        l.amountPaise,
      ]),
    ).toEqual([['Hamali', 3_000]]);
  });

  it('keeps a changed amount only where the charge type allows it', () => {
    const open = rule({ name: 'Hamali', formula: '5 * packages', autoApply: true });
    const locked = { ...open, allowOverride: false };
    const changed = [
      { chargeTypeId: 'Hamali', name: 'Hamali', amountPaise: 1_500, overridden: true },
    ];
    expect(applyChargeRules(changed, [open], scope)[0]?.amountPaise).toBe(1_500);
    expect(applyChargeRules(changed, [locked], scope)[0]?.amountPaise).toBe(2_000);
  });

  it('leaves ordinary charges as typed', () => {
    const lines = [{ chargeTypeId: null, name: 'Packing', amountPaise: 7_500 }];
    expect(applyChargeRules(lines, [], scope)).toEqual([
      {
        chargeTypeId: null,
        name: 'Packing',
        amountPaise: 7_500,
        overridden: false,
        calculated: false,
      },
    ]);
  });
});
