import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let ops: Client;
let branchId: string;
let st: Record<string, string>;
let holderId: string;
let leaseId: string;

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  const naad = await prisma.tenant.create({ data: { slug: 'naad', name: 'Naad Logistics' } });
  const admin = await loginAs(app, prisma, naad, ['ADMIN']);
  ops = await loginAs(app, prisma, naad, ['OPS']);
  branchId = (
    await admin.post('/branches', { code: 'RJT', name: 'Rajkot', city: 'Rajkot', stateCode: '24' })
  ).body.id;
  st = {};
  for (const code of ['RJT', 'HWH'])
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
  holderId = (await admin.post('/leaseholders', { name: 'Shree Leasing', source: 'IREPS' })).body
    .id;
  leaseId = (
    await admin.post('/leases', {
      leaseholderId: holderId,
      trainNumber: '22957',
      compartment: 'SLR',
    })
  ).body.id;
});

const open = (token: string) => request(app.getHttpServer()).get(`/public/share/${token}`);

const loadWithBilty = async (extra: Record<string, unknown>) => {
  const load = (
    await ops.post('/loads', {
      branchId,
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      trainNumber: '22957',
      departureDate: '2026-11-14',
      ...extra,
    })
  ).body;
  const bilty = (
    await ops.post('/bilties', {
      branchId,
      mode: 'RAIL',
      biltyDate: '2026-11-13',
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      consignor: { name: 'Secret Sender Pvt Ltd', mobile: '9876543210' },
      consignee: { name: 'Hidden Buyer' },
      packages: 4,
      packing: 'Cartons',
      contents: 'Brass parts',
      actualWeightGrams: 42_000,
      chargeableWeightGrams: 45_000,
      rateBasis: 'FIXED',
      fixedAmountPaise: 123_456,
      paymentType: 'TO_PAY',
      deliveryType: 'STATION',
      riskType: 'OWNER',
    })
  ).body;
  expect(
    (await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [bilty.id] })).status,
  ).toBeLessThan(300);
  return load;
};

describe('lease sheet for the leaseholder', () => {
  it('shows the load and its goods, never the customers or their money', async () => {
    const load = await loadWithBilty({
      bookingType: 'LEASE',
      leaseId,
      mrNumber: 'MR-77',
      mrAmountPaise: 250_000,
    });
    const link = await ops.post('/share-links', { kind: 'LEASE_LOAD', id: load.id, days: 7 });
    expect(link.status).toBe(201);
    const res = await open(link.body.token);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      kind: 'LEASE_LOAD',
      load: null,
      bilties: [],
      quotation: null,
    });
    expect(res.body.leaseSheet).toMatchObject({
      number: load.number,
      leaseholderName: 'Shree Leasing',
      from: 'RJT · RJT',
      to: 'HWH · HWH',
      trainNumber: '22957',
      departureDate: '2026-11-14',
      compartment: 'SLR',
      mrNumber: 'MR-77',
      mrAmountPaise: 250_000,
      totals: { bilties: 1, packages: 4, chargeableWeightGrams: 45_000 },
      rows: [{ to: 'HWH', packages: 4, packing: 'Cartons', contents: 'Brass parts' }],
    });
    const everything = JSON.stringify(res.body);
    for (const secret of ['Secret Sender', 'Hidden Buyer', '9876543210', '123456']) {
      expect(everything).not.toContain(secret);
    }

    // Listed under its own kind, apart from the agent's links.
    expect((await ops.get(`/share-links?kind=LEASE_LOAD&id=${load.id}`)).body).toHaveLength(1);
    expect((await ops.get(`/share-links?kind=LOAD&id=${load.id}`)).body).toHaveLength(0);
  });

  it('needs a leaseholder on the load', async () => {
    const railway = await loadWithBilty({ bookingType: 'RAILWAY', railwayFreightPaise: 10_000 });
    const res = await ops.post('/share-links', { kind: 'LEASE_LOAD', id: railway.id });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/leaseholder/);
  });
});
