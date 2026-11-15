import { describe, expect, it } from 'vitest';
import { exceptionActionSchema, exceptionActionsFor, exceptionTarget } from './exceptions';

describe('exception actions', () => {
  it('offers only the moves the status rules allow', () => {
    expect(exceptionActionsFor({ status: 'RECEIVED_AT_DESTINATION', heldFrom: null })).toEqual([
      'HOLD',
      'RETURN',
      'DAMAGED',
      'LOST',
    ]);
    expect(exceptionActionsFor({ status: 'ON_HOLD', heldFrom: 'LR_GENERATED' })).toEqual([
      'RESUME',
      'RETURN',
    ]);
    expect(exceptionActionsFor({ status: 'RETURN_TO_ORIGIN', heldFrom: null })).toEqual([
      'RETURNED',
      'DAMAGED',
      'LOST',
    ]);
    expect(exceptionActionsFor({ status: 'DELIVERED', heldFrom: null })).toEqual([]);
  });

  it('resumes to where it was held from, and never holds a bilty on a load', () => {
    expect(
      exceptionTarget('RESUME', { status: 'ON_HOLD', heldFrom: 'RECEIVED_AT_DESTINATION' }),
    ).toBe('RECEIVED_AT_DESTINATION');
    expect(exceptionTarget('RESUME', { status: 'ON_HOLD', heldFrom: null })).toBeNull();
    expect(exceptionTarget('HOLD', { status: 'MANIFESTED', heldFrom: null })).toBeNull();
    expect(exceptionTarget('HOLD', { status: 'LR_GENERATED', heldFrom: null })).toBe('ON_HOLD');
  });

  it('needs a reason to hold, return or mark damaged or lost', () => {
    expect(exceptionActionSchema.safeParse({ action: 'HOLD', note: '' }).success).toBe(false);
    expect(exceptionActionSchema.safeParse({ action: 'LOST', note: 'Not found' }).success).toBe(
      true,
    );
    expect(exceptionActionSchema.safeParse({ action: 'RESUME' }).success).toBe(true);
  });
});
