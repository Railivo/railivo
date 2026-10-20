import { describe, expect, it } from 'vitest';
import {
  applyCustomFields,
  customFieldInputSchema,
  displayCustomValue,
  formulaProblem,
  knownNames,
} from './custom-fields';

const def = (d: Record<string, unknown>) =>
  customFieldInputSchema.parse({ entity: 'BILTY', label: 'Field', type: 'TEXT', ...d });

describe('custom field definitions', () => {
  it('needs a proper key, choices for dropdowns and a formula for formula fields', () => {
    expect(
      customFieldInputSchema.safeParse({
        entity: 'BILTY',
        key: 'Bad Key',
        label: 'X',
        type: 'TEXT',
      }).success,
    ).toBe(false);
    expect(
      customFieldInputSchema.safeParse({
        entity: 'BILTY',
        key: 'packages',
        label: 'X',
        type: 'NUMBER',
      }).error?.issues[0]?.message,
    ).toMatch(/built-in/);
    expect(
      customFieldInputSchema.safeParse({
        entity: 'BILTY',
        key: 'kind',
        label: 'X',
        type: 'SELECT',
        options: ['One'],
      }).success,
    ).toBe(false);
    expect(
      customFieldInputSchema.safeParse({
        entity: 'BILTY',
        key: 'calc',
        label: 'X',
        type: 'FORMULA',
      }).success,
    ).toBe(false);
  });

  it('checks formulas against the fields they may use', () => {
    const known = knownNames('BILTY', ['cover']);
    expect(formulaProblem('max(50, declared_value * 0.002)', known)).toBeNull();
    expect(formulaProblem('cover * 2 + nonsense', known)).toBe('Unknown field: nonsense');
    expect(formulaProblem('max(1,', known)).toMatch(/ends too early|not closed/);
  });
});

describe('applyCustomFields', () => {
  const builtIns = { mode: 'AIR', declared_value: 80000, packages: 3 };

  it('stores values by type: money in paise, weight in grams, choices checked', () => {
    const defs = [
      def({ key: 'cover', type: 'MONEY' }),
      def({ key: 'net_weight', type: 'WEIGHT' }),
      def({ key: 'fragile', type: 'BOOLEAN' }),
      def({ key: 'colour', type: 'SELECT', options: ['Red', 'Blue'] }),
      def({ key: 'po_date', type: 'DATE' }),
    ];
    const r = applyCustomFields(
      defs,
      {
        cover: '1,250.50',
        net_weight: '12.5',
        fragile: 'on',
        colour: 'Blue',
        po_date: '2026-10-20',
      },
      builtIns,
    );
    expect(r.errors).toEqual({});
    expect(r.values).toEqual({
      cover: 125050,
      net_weight: 12500,
      fragile: true,
      colour: 'Blue',
      po_date: '2026-10-20',
    });
    expect(applyCustomFields(defs, { colour: 'Green' }, builtIns).errors).toEqual({
      'customFields.colour': 'Choose one of the options',
    });
  });

  it('applies "show when", "required when" and defaults', () => {
    const defs = [
      def({ key: 'awb_number', label: 'AWB number', showWhen: "mode == 'AIR'", required: true }),
      def({ key: 'insurer', label: 'Insurer', requiredWhen: 'declared_value >= 50000' }),
      def({ key: 'channel', defaultValue: 'Walk-in' }),
    ];
    expect(applyCustomFields(defs, {}, builtIns).errors).toEqual({
      'customFields.awb_number': 'AWB number is required',
      'customFields.insurer': 'Insurer is required',
    });
    const rail = applyCustomFields(
      defs,
      { awb_number: 'ignored' },
      { ...builtIns, mode: 'RAIL', declared_value: 1000 },
    );
    expect(rail.errors).toEqual({});
    expect(rail.values).toEqual({ insurer: null, channel: 'Walk-in' });
  });

  it('calculates formulas in order, using earlier fields', () => {
    const defs = [
      def({ key: 'cover', type: 'MONEY' }),
      def({
        key: 'premium',
        type: 'FORMULA',
        formula: 'max(50, cover * 0.002)',
        formulaFormat: 'MONEY',
      }),
      def({
        key: 'with_gst',
        type: 'FORMULA',
        formula: 'round(premium * 1.18, 2)',
        formulaFormat: 'MONEY',
      }),
    ];
    const r = applyCustomFields(defs, { cover: '100000', premium: 9999 }, builtIns);
    expect(r.values).toEqual({ cover: 10000000, premium: 200, with_gst: 236 });
    expect(displayCustomValue(defs[1] as never, 200)).toBe('₹200.00');
    expect(displayCustomValue(def({ key: 'amount', type: 'MONEY' }), 125050)).toBe('₹1,250.50');
  });
});
