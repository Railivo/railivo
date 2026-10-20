import { describe, expect, it } from 'vitest';
import { loadInputSchema, markLoadedSchema, mobilesMatch, trackQuerySchema } from './loads';

const id = (n: number) => `0198f000-0000-7000-8000-00000000000${n}`;

describe('mobilesMatch', () => {
  it('matches the same number written differently', () => {
    expect(mobilesMatch('+91 98300 00001', '9830000001')).toBe(true);
    expect(mobilesMatch('098300-00001', '919830000001')).toBe(true);
  });

  it('does not match different, short or missing numbers', () => {
    expect(mobilesMatch('9830000001', '9830000002')).toBe(false);
    expect(mobilesMatch('30000001', '9830000001')).toBe(false);
    expect(mobilesMatch(null, '9830000001')).toBe(false);
  });
});

describe('loadInputSchema', () => {
  it('accepts a load without a train number yet, cleaning blanks', () => {
    const load = loadInputSchema.parse({
      branchId: id(1),
      originStationId: id(2),
      destinationStationId: '',
      trainNumber: '',
      leaseholderId: '',
    });
    expect(load.trainNumber).toBeUndefined();
    expect(load.destinationStationId).toBeNull();
  });

  it('uppercases and checks the train number', () => {
    expect(
      loadInputSchema.parse({ branchId: id(1), originStationId: id(2), trainNumber: ' 22957 ' })
        .trainNumber,
    ).toBe('22957');
    expect(
      loadInputSchema.safeParse({ branchId: id(1), originStationId: id(2), trainNumber: '22-957' })
        .success,
    ).toBe(false);
  });

  it('refuses the same station as origin and destination', () => {
    const result = loadInputSchema.safeParse({
      branchId: id(1),
      originStationId: id(2),
      destinationStationId: id(2),
    });
    expect(result.error?.issues[0]?.path).toEqual(['destinationStationId']);
  });
});

describe('markLoadedSchema', () => {
  it('needs to know who confirmed the loading', () => {
    expect(markLoadedSchema.safeParse({ reportedBy: '' }).success).toBe(false);
    expect(markLoadedSchema.parse({ reportedBy: 'Agent Ravi by phone' }).reportedBy).toBe(
      'Agent Ravi by phone',
    );
  });
});

describe('trackQuerySchema', () => {
  it('normalises the bilty number and mobile', () => {
    expect(
      trackQuerySchema.parse({ number: ' nl/rjt/rail/26-27/0001 ', mobile: '+91 98300-00001' }),
    ).toEqual({
      number: 'NL/RJT/RAIL/26-27/0001',
      mobile: '919830000001',
    });
  });
});
