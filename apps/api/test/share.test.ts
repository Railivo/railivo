import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Awaited<ReturnType<typeof loginAs>>;
let other: Awaited<ReturnType<typeof loginAs>>;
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
  const partner = await prisma.tenant.create({ data: { slug: 'partner', name: 'Partner' } });
  admin = await loginAs(app, prisma, naad, ['ADMIN']);
  other = await loginAs(app, prisma, partner, ['ADMIN']);
  branchId = (
    await admin.post('/branches', { code: 'RJT', name: 'Rajkot', city: 'Rajkot', stateCode: '24' })
  ).body.id;
  st = {};
  for (const code of ['RJT', 'HWH'])
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
  await admin.post('/rates', {
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    ratePerKgPaise: 2000,
  });
});

const open = (token: string) => request(app.getHttpServer()).get(`/public/share/${token}`);

async function bilty() {
  return (
    await admin.post('/bilties', {
      branchId,
      mode: 'RAIL',
      biltyDate: '2026-10-21',
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      consignor: { name: 'Sender', mobile: '9876500001' },
      consignee: { name: 'Receiver', mobile: '9830000001' },
      packages: 2,
      actualWeightGrams: 10_000,
      chargeableWeightGrams: 10_000,
      rateBasis: 'PER_KG',
      paymentType: 'TO_PAY',
      deliveryType: 'STATION',
      riskType: 'OWNER',
    })
  ).body as { id: string; number: string };
}

describe('share links', () => {
  it('opens a bilty without a login until it expires or is revoked', async () => {
    const b = await bilty();
    const made = await admin.post('/share-links', { kind: 'BILTY', id: b.id, days: 7 });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const token = made.body.token as string;
    expect(token.length).toBeGreaterThan(20);
    // Only a hash is stored.
    expect(await prisma.shareLink.count({ where: { tokenHash: token } })).toBe(0);

    const seen = await open(token);
    expect(seen.status).toBe(200);
    expect(seen.body).toMatchObject({ kind: 'BILTY', company: { legalName: 'Naad Logistics' } });
    expect(seen.body.bilties[0]).toMatchObject({ number: b.number, warnings: [] });
    expect(seen.body.branches.map((x: { code: string }) => x.code)).toEqual(['RJT']);

    const [listed] = (await admin.get(`/share-links?kind=BILTY&id=${b.id}`)).body;
    expect(listed).toMatchObject({ viewCount: 1, revokedAt: null });
    expect(listed.token).toBeUndefined();

    expect((await other.post('/share-links', { kind: 'BILTY', id: b.id })).status).toBe(404);
    expect((await admin.post('/share-links', { kind: 'BILTY', id: b.id, days: 5 })).status).toBe(
      400,
    );

    await admin.post(`/share-links/${listed.id}/revoke`);
    expect((await open(token)).status).toBe(404);
    expect((await open('not-a-real-token-at-all-xyz')).status).toBe(404);

    const old = (await admin.post('/share-links', { kind: 'BILTY', id: b.id })).body;
    await prisma.shareLink.update({
      where: { id: old.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await open(old.token)).status).toBe(404);
  });

  it('shares a load with its manifest and every bilty, for the agent', async () => {
    const a = await bilty();
    const b = await bilty();
    const load = (
      await admin.post('/loads', {
        branchId,
        originStationId: st.RJT,
        destinationStationId: st.HWH,
      })
    ).body;
    await admin.post(`/loads/${load.id}/bilties`, { biltyIds: [a.id, b.id] });
    const link = (await admin.post('/share-links', { kind: 'LOAD', id: load.id })).body;
    const seen = (await open(link.token)).body;
    expect(seen.kind).toBe('LOAD');
    expect(seen.load.number).toBe(load.number);
    expect(seen.bilties.map((x: { number: string }) => x.number).sort()).toEqual(
      [a.number, b.number].sort(),
    );
  });
});
