import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Client;
let ops: Client;
let branchId: string;
let st: Record<string, string>;
let holder: { id: string; name: string };
let lease: { id: string };

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  const naad = await prisma.tenant.create({ data: { slug: 'naad', name: 'Naad Logistics' } });
  admin = await loginAs(app, prisma, naad, ['ADMIN']);
  ops = await loginAs(app, prisma, naad, ['OPS']);
  branchId = (
    await admin.post('/branches', { code: 'RJT', name: 'Rajkot', city: 'Rajkot', stateCode: '24' })
  ).body.id;
  st = {};
  for (const code of ['RJT', 'HWH'])
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
  holder = (await admin.post('/leaseholders', { name: 'Shree Leasing', source: 'IREPS' })).body;
  lease = (
    await admin.post('/leases', {
      leaseholderId: holder.id,
      trainNumber: '22957',
      compartment: 'SLR',
      capacityKg: 100,
      validFrom: '2026-11-10',
      validTo: '2026-11-20',
    })
  ).body;
});

const bilty = async (kg: number) =>
  (
    await ops.post('/bilties', {
      branchId,
      mode: 'RAIL',
      biltyDate: '2026-11-13',
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      consignor: { name: 'Sender' },
      consignee: { name: 'Receiver' },
      packages: 1,
      actualWeightGrams: kg * 1000,
      chargeableWeightGrams: kg * 1000,
      rateBasis: 'FIXED',
      fixedAmountPaise: 10_000,
      paymentType: 'PAID',
      deliveryType: 'STATION',
      riskType: 'OWNER',
    })
  ).body.id as string;

const loadInput = (extra: Record<string, unknown> = {}) => ({
  branchId,
  originStationId: st.RJT,
  destinationStationId: st.HWH,
  trainNumber: '22957',
  departureDate: '2026-11-14',
  bookingType: 'LEASE',
  leaseId: lease.id,
  mrNumber: 'MR-1',
  mrAmountPaise: 250_000,
  ...extra,
});

const holderLedger = async () => {
  const rows = (await admin.get('/accounts/ledgers')).body as {
    name: string;
    balancePaise: number;
  }[];
  return rows.find((r) => r.name.startsWith(holder.name));
};

describe('lease space', () => {
  it('picking a lease sets its leaseholder and posts what they are owed', async () => {
    const load = (await ops.post('/loads', loadInput())).body;
    expect(load).toMatchObject({ leaseId: lease.id, leaseholder: { id: holder.id } });

    const vouchers = (await admin.get('/accounts/vouchers?from=2026-11-14&to=2026-11-14')).body;
    expect(vouchers).toHaveLength(1);
    expect(vouchers[0]).toMatchObject({
      type: 'JOURNAL',
      sourceType: 'LOAD_LEASE',
      sourceId: load.id,
    });
    expect(Math.abs((await holderLedger())?.balancePaise ?? 0)).toBe(250_000);

    // A changed MR amount follows; cancelling takes it back out.
    await ops.put(`/loads/${load.id}`, loadInput({ mrAmountPaise: 300_000 }));
    expect(Math.abs((await holderLedger())?.balancePaise ?? 0)).toBe(300_000);
    expect(
      (await ops.post(`/loads/${load.id}/cancel`, { reason: 'Train cancelled' })).status,
    ).toBeLessThan(300);
    expect((await holderLedger())?.balancePaise ?? 0).toBe(0);

    // A lease of another leaseholder can't be paired with this one.
    const other = (await admin.post('/leaseholders', { name: 'Other', source: 'IREPS' })).body;
    expect((await ops.post('/loads', loadInput({ leaseholderId: other.id }))).status).toBe(400);
  });

  it('shows booked weight per day against capacity', async () => {
    const a = (await ops.post('/loads', loadInput())).body;
    await ops.post(`/loads/${a.id}/bilties`, { biltyIds: [await bilty(60), await bilty(25)] });
    const b = (await ops.post('/loads', loadInput({ departureDate: '2026-11-15' }))).body;
    await ops.post(`/loads/${b.id}/bilties`, { biltyIds: [await bilty(130)] });
    // Not on the lease: not counted.
    await ops.post('/loads', loadInput({ leaseId: undefined }));

    const cal = (await ops.get('/leases/calendar?from=2026-11-08&days=10')).body;
    expect(cal.days).toHaveLength(10);
    expect(cal.rows).toHaveLength(1);
    const day = (d: string) => cal.rows[0].days.find((x: { date: string }) => x.date === d);
    expect(day('2026-11-08')).toMatchObject({ outside: true, bookedGrams: 0 });
    expect(day('2026-11-14')).toMatchObject({ outside: false, bookedGrams: 85_000, loads: 1 });
    expect(day('2026-11-15')).toMatchObject({ bookedGrams: 130_000 });
    expect(cal.rows[0]).toMatchObject({
      leaseholder: { name: 'Shree Leasing' },
      lease: { capacityKg: 100 },
    });

    // A window after the lease ends shows no leases.
    expect((await ops.get('/leases/calendar?from=2026-12-01')).body.rows).toEqual([]);
  });
});
