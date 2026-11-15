import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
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
let patel: { id: string; name: string };
let other: { id: string; name: string };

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
  patel = (await admin.post('/parties', { name: 'Patel Traders', mobile: '9876543210' })).body;
  other = (await admin.post('/parties', { name: 'Someone Else' })).body;
});

const bilty = async (consignor: { id: string; name: string }) => {
  const res = await ops.post('/bilties', {
    branchId,
    mode: 'RAIL',
    biltyDate: '2026-11-13',
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    consignor: { partyId: consignor.id, name: consignor.name },
    consignee: { name: 'Receiver' },
    packages: 3,
    actualWeightGrams: 30_000,
    chargeableWeightGrams: 30_000,
    rateBasis: 'FIXED',
    fixedAmountPaise: 60_000,
    paymentType: 'PAID',
    deliveryType: 'STATION',
    riskType: 'OWNER',
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { id: string; number: string };
};

async function portalLogin(partyId: string, email: string) {
  const made = await admin.post(`/parties/${partyId}/portal-users`, { name: 'Asha Patel', email });
  const res = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ tenantSlug: 'naad', email, password: made.body.temporaryPassword });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  const token = res.body.accessToken as string;
  return {
    get: (path: string) =>
      request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, body?: object) =>
      request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${token}`).send(body),
  };
}

const damaged = (biltyId: string, extra: Record<string, unknown> = {}) => ({
  biltyId,
  kind: 'DAMAGE',
  description: 'Two cartons arrived crushed and wet.',
  claimedPaise: 250_000,
  ...extra,
});

describe('claims', () => {
  it('lets a customer claim on their own shipment, and the office settle it', async () => {
    const mine = await bilty(patel);
    const theirs = await bilty(other);
    const customer = await portalLogin(patel.id, 'asha@patel.test');

    expect((await customer.post('/portal/claims', damaged(theirs.id))).status).toBe(404);
    expect(
      (await customer.post('/portal/claims', damaged(mine.id, { description: 'bad' }))).status,
    ).toBe(400);
    const raised = await customer.post('/portal/claims', damaged(mine.id));
    expect(raised.status, JSON.stringify(raised.body)).toBe(201);
    expect(raised.body).toMatchObject({
      number: expect.stringMatching(/\/CLM\/\d{2}-\d{2}\/0001$/),
      status: 'OPEN',
      raisedBy: 'CUSTOMER',
      bilty: { id: mine.id, number: mine.number },
      claimedPaise: 250_000,
    });
    expect(raised.body).not.toHaveProperty('investigationNote');
    // One open claim per shipment.
    expect((await customer.post('/portal/claims', damaged(mine.id))).status).toBe(400);

    // The office sees it, with the customer; the badge counts it.
    const listed = (await ops.get('/claims')).body;
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ party: { id: patel.id }, raisedByName: 'Asha Patel' });
    expect((await ops.get('/claims/open-count')).body).toEqual({ count: 1 });
    expect((await ops.get(`/claims?biltyId=${mine.id}`)).body).toHaveLength(1);
    expect((await ops.get(`/claims?biltyId=${theirs.id}`)).body).toHaveLength(0);

    const id = raised.body.id as string;
    const looking = await ops.post(`/claims/${id}/investigate`, { note: 'Asked RJT for photos' });
    expect(looking.body).toMatchObject({
      status: 'INVESTIGATING',
      investigationNote: 'Asked RJT for photos',
    });
    // Settling is for Bilties: Full.
    expect(
      (await ops.post(`/claims/${id}/settle`, { settledPaise: 200_000, note: 'Credit note' }))
        .status,
    ).toBe(403);
    expect((await admin.post(`/claims/${id}/settle`, { settledPaise: 200_000 })).status).toBe(400);
    const settled = await admin.post(`/claims/${id}/settle`, {
      settledPaise: 200_000,
      note: 'Credit note for two cartons',
    });
    expect(settled.body).toMatchObject({
      status: 'SETTLED',
      settledPaise: 200_000,
      resolution: 'Credit note for two cartons',
    });
    expect(settled.body.resolvedAt).toBeTruthy();
    expect((await admin.post(`/claims/${id}/reject`, { reason: 'Changed my mind' })).status).toBe(
      400,
    );
    expect((await ops.get('/claims/open-count')).body).toEqual({ count: 0 });

    // The customer sees the outcome but not the office's note.
    const seen = (await customer.get('/portal/claims')).body;
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ status: 'SETTLED', settledPaise: 200_000 });
    expect(seen[0]).not.toHaveProperty('investigationNote');

    const actions = (
      await prisma.auditLog.findMany({ where: { entityId: id }, orderBy: { createdAt: 'asc' } })
    ).map((a) => a.action);
    expect(actions).toEqual(['claim.raised', 'claim.investigating', 'claim.settled']);
  });

  it('lets the office raise a claim for the billed customer, and reject it', async () => {
    const b = await bilty(patel);
    expect((await ops.post('/claims', damaged(b.id, { kind: 'LOST' }))).status).toBe(400);
    const made = await ops.post('/claims', damaged(b.id, { kind: 'SHORTAGE', claimedPaise: '' }));
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body).toMatchObject({
      raisedBy: 'OFFICE',
      party: { id: patel.id, name: 'Patel Traders' },
      claimedPaise: null,
      kind: 'SHORTAGE',
    });
    const rejected = await admin.post(`/claims/${made.body.id}/reject`, {
      reason: 'All packages were delivered and signed for',
    });
    expect(rejected.body).toMatchObject({ status: 'REJECTED', settledPaise: null });
    // A claim the office raised for them shows in the customer's portal too.
    const customer = await portalLogin(patel.id, 'asha@patel.test');
    expect((await customer.get('/portal/claims')).body).toHaveLength(1);
  });
});
