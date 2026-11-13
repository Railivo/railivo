import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let ops: Client;
let admin: Client;
let branchId: string;
let st: Record<string, string>;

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
  for (const code of ['RJT', 'HWH', 'NDLS'])
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
});

const book = (biltyDate: string, to: string, consignor: Record<string, string>) =>
  ops.post('/bilties', {
    branchId,
    mode: 'RAIL',
    biltyDate,
    originStationId: st.RJT,
    destinationStationId: st[to],
    consignor: { name: 'Patel Traders', ...consignor },
    consignee: { name: `Buyer at ${to}` },
    packages: 3,
    actualWeightGrams: 30_000,
    chargeableWeightGrams: 30_000,
    rateBasis: 'FIXED',
    fixedAmountPaise: 60_000,
    paymentType: 'PAID',
    deliveryType: 'STATION',
    riskType: 'OWNER',
  });

describe('quick bilty lookup', () => {
  it("finds the consignor's latest booking by mobile or GSTIN", async () => {
    await book('2026-11-10', 'HWH', { mobile: '98765 43210' });
    const latest = (await book('2026-11-12', 'NDLS', { mobile: '+91 9876543210' })).body;
    const cancelled = (await book('2026-11-13', 'HWH', { mobile: '9876543210' })).body;
    expect(
      (await admin.post(`/bilties/${cancelled.id}/cancel`, { reason: 'Customer changed mind' }))
        .status,
    ).toBeLessThan(300);
    await book('2026-11-11', 'HWH', { gstin: '03ABCDE1234F1ZA' });

    const byMobile = await ops.post('/bilties/quick-lookup', { q: '098765-43210' });
    expect(byMobile.status).toBe(200);
    expect(byMobile.body.lastBilty).toMatchObject({
      id: latest.id,
      consignorName: 'Patel Traders',
    });

    expect(
      (await ops.post('/bilties/quick-lookup', { q: '03abcde1234f1za' })).body.lastBilty,
    ).toMatchObject({
      route: 'RJT → HWH',
      biltyDate: '2026-11-11',
    });
    expect((await ops.post('/bilties/quick-lookup', { q: '9123456789' })).body).toEqual({
      lastBilty: null,
    });
    expect((await ops.post('/bilties/quick-lookup', { q: 'Patel' })).status).toBe(400);
  });
});
