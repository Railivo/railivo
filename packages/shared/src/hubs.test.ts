import { describe, expect, it } from 'vitest';
import { dispatchInputSchema, dispatchStatusFor, hubInputSchema } from './hubs';

const id = '01900000-0000-7000-8000-000000000001';

describe('hub dispatches', () => {
  it('is on the way until something is received, and closes once everything is loaded', () => {
    expect(dispatchStatusFor([{ received: false, loaded: false }])).toBe('SENT');
    expect(
      dispatchStatusFor([
        { received: true, loaded: false },
        { received: false, loaded: false },
      ]),
    ).toBe('RECEIVED');
    expect(
      dispatchStatusFor([
        { received: true, loaded: true },
        { received: true, loaded: false },
      ]),
    ).toBe('RECEIVED');
    expect(dispatchStatusFor([{ received: true, loaded: true }])).toBe('CLOSED');
    expect(dispatchStatusFor([])).toBe('SENT');
  });

  it('checks the driver mobile and needs at least one bilty', () => {
    const base = { branchId: id, hubId: id, sentOn: '2026-10-20', biltyIds: [id] };
    expect(
      dispatchInputSchema.parse({
        ...base,
        driverMobile: '98765 43210',
        vehicleNumber: 'gj03ab1234',
      }),
    ).toMatchObject({
      driverMobile: '9876543210',
      vehicleNumber: 'GJ03AB1234',
    });
    expect(dispatchInputSchema.safeParse({ ...base, driverMobile: '12345' }).success).toBe(false);
    expect(dispatchInputSchema.safeParse({ ...base, biltyIds: [] }).success).toBe(false);
  });

  it('needs at least one station for a hub', () => {
    expect(
      hubInputSchema.safeParse({ name: 'Ahmedabad', branchId: id, stationIds: [] }).success,
    ).toBe(false);
    expect(
      hubInputSchema.parse({ name: 'Ahmedabad', branchId: id, stationIds: [id] }).agentIds,
    ).toEqual([]);
  });
});
