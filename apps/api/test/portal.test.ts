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

const bilty = (
  consignor: { id: string; name: string },
  consignee: { id?: string; name: string },
  extra: Record<string, unknown> = {},
) =>
  ops.post('/bilties', {
    branchId,
    mode: 'RAIL',
    biltyDate: '2026-11-13',
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    consignor: { partyId: consignor.id, name: consignor.name },
    consignee: { partyId: consignee.id, name: consignee.name },
    packages: 3,
    actualWeightGrams: 30_000,
    chargeableWeightGrams: 30_000,
    rateBasis: 'FIXED',
    fixedAmountPaise: 60_000,
    paymentType: 'TO_PAY',
    billTo: 'CONSIGNEE',
    deliveryType: 'STATION',
    riskType: 'OWNER',
    ...extra,
  });

async function portalLogin(email: string, password: string) {
  const res = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ tenantSlug: 'naad', email, password });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  const token = res.body.accessToken as string;
  const get = (path: string) =>
    request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`);
  const post = (path: string, body?: object) =>
    request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${token}`).send(body);
  const del = (path: string) =>
    request(app.getHttpServer()).delete(path).set('Authorization', `Bearer ${token}`);
  return { get, post, del, user: res.body.user };
}

describe('customer portal', () => {
  it('lets the office give a customer a login, which sees only their own bilties', async () => {
    // Making logins needs the users area: ops can see the list but not add.
    expect((await ops.get(`/parties/${patel.id}/portal-users`)).status).toBe(200);
    expect(
      (
        await ops.post(`/parties/${patel.id}/portal-users`, {
          name: 'Asha',
          email: 'asha@patel.test',
        })
      ).status,
    ).toBe(403);
    const made = await admin.post(`/parties/${patel.id}/portal-users`, {
      name: 'Asha Patel',
      email: 'Asha@Patel.test',
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body.user).toMatchObject({
      email: 'asha@patel.test',
      isActive: true,
      mustChangePassword: true,
    });
    expect(made.body.temporaryPassword).toMatch(/^[A-Za-z2-9]{12}$/);
    expect(
      (
        await admin.post(`/parties/${patel.id}/portal-users`, {
          name: 'Another',
          email: 'asha@patel.test',
        })
      ).status,
    ).toBe(409);

    // Sent by Patel, billed to the receiver; received by Patel, billed to Patel; and not theirs.
    const sent = (await bilty(patel, { name: 'Kolkata Buyer' })).body;
    const received = (await bilty(other, patel)).body;
    const notMine = (await bilty(other, { name: 'Third Party' })).body;
    const cancelled = (await bilty(patel, { name: 'Gone' })).body;
    await admin.post(`/bilties/${cancelled.id}/cancel`, { reason: 'Customer cancelled' });

    const customer = await portalLogin('asha@patel.test', made.body.temporaryPassword);
    expect(customer.user).toMatchObject({ partyId: patel.id, roles: ['BUSINESS_USER'] });

    const overview = (await customer.get('/portal/overview')).body;
    expect(overview).toMatchObject({
      customerName: 'Patel Traders',
      counts: { BOOKED: 2, IN_TRANSIT: 0, DELIVERED: 0 },
      duePaise: received.totals.balancePaise,
    });
    const list = (await customer.get('/portal/bilties')).body;
    expect(list.map((b: { number: string }) => b.number).sort()).toEqual(
      [sent.number, received.number].sort(),
    );
    expect(list.find((b: { id: string }) => b.id === sent.id)).toMatchObject({
      direction: 'SENT',
      otherParty: 'Kolkata Buyer',
      stage: 'BOOKED',
      duePaise: 0,
    });
    expect((await customer.get(`/portal/bilties/${received.id}`)).body).toMatchObject({
      direction: 'RECEIVED',
      consignorName: 'Someone Else',
      timeline: [{ status: 'LR_GENERATED' }],
    });
    // Other customers' and cancelled bilties don't exist for them.
    expect((await customer.get(`/portal/bilties/${notMine.id}`)).status).toBe(404);
    expect((await customer.get(`/portal/bilties/${cancelled.id}`)).status).toBe(404);
    // Book again from what they sent; not from what they received or another's.
    expect((await customer.get(`/portal/bilties/${sent.id}/again`)).body).toMatchObject({
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      packages: 3,
      weightGrams: 30_000,
      receiverName: 'Kolkata Buyer',
    });
    expect((await customer.get(`/portal/bilties/${received.id}/again`)).status).toBe(404);
    expect((await customer.get(`/portal/bilties/${notMine.id}/again`)).status).toBe(404);
    expect((await customer.get('/portal/bilties?stage=IN_TRANSIT')).body).toEqual([]);

    // Nothing of the office or agent areas.
    for (const path of ['/bilties', '/parties', '/requirements', '/agent/bilties', '/users']) {
      expect((await customer.get(path)).status, path).toBe(403);
    }
    // Office staff aren't portal users.
    expect((await ops.get('/portal/overview')).status).toBe(403);

    // A reset gives a new password and ends their sessions; switched off, they can't log in.
    const reset = await admin.post(`/portal-users/${made.body.user.id}/reset-password`);
    expect(reset.body.temporaryPassword).not.toBe(made.body.temporaryPassword);
    await admin.post(`/portal-users/${made.body.user.id}/active`, { isActive: false });
    const blocked = await request(app.getHttpServer()).post('/auth/login').send({
      tenantSlug: 'naad',
      email: 'asha@patel.test',
      password: reset.body.temporaryPassword,
    });
    expect(blocked.status).toBe(401);
    // Staff logins can't be managed from here.
    const staff = await prisma.user.findFirstOrThrow({ where: { roles: { has: 'OPS' } } });
    expect((await admin.post(`/portal-users/${staff.id}/reset-password`)).status).toBe(404);

    const actions = (
      await prisma.auditLog.findMany({ where: { action: { startsWith: 'portal_user.' } } })
    ).map((a) => a.action);
    expect(actions.sort()).toEqual([
      'portal_user.created',
      'portal_user.disabled',
      'portal_user.password_reset',
    ]);
  });

  it('books from the portal: the office hears first, and the customer follows it', async () => {
    const login = async (party: { id: string }, email: string) => {
      const made = await admin.post(`/parties/${party.id}/portal-users`, {
        name: 'Someone',
        email,
      });
      return portalLogin(email, made.body.temporaryPassword);
    };
    const customer = await login(patel, 'asha@patel.test');
    const stranger = await login(other, 'x@else.test');
    expect((await customer.get('/portal/stations')).body).toHaveLength(2);

    const ask = {
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      packages: 4,
      weightGrams: 40_000,
      goods: 'Brass parts',
      receiverName: 'Kolkata Buyer',
      acceptTerms: true,
    };
    expect((await customer.post('/portal/requests', { ...ask, acceptTerms: false })).status).toBe(
      400,
    );
    const made = await customer.post('/portal/requests', ask);
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body).toMatchObject({ status: 'NEW', route: 'RJT → HWH', biltyNumber: null });
    // Book again starts from it; only for the customer who asked.
    expect((await customer.get(`/portal/requests/${made.body.id}/again`)).body).toMatchObject({
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      packages: 4,
      weightGrams: 40_000,
      goods: 'Brass parts',
      receiverName: 'Kolkata Buyer',
      pickup: false,
    });

    // The office sees who sent it, from the customer record, not typed by the customer.
    const [r] = (await ops.get('/requirements?status=NEW')).body;
    expect(r).toMatchObject({
      id: made.body.id,
      source: 'PORTAL',
      partyId: patel.id,
      customerName: 'Patel Traders',
      customerMobile: '9876543210',
      createdByName: 'Someone (customer)',
    });

    // The office sees it on the customer's page too.
    expect((await ops.get(`/parties/${patel.id}/requests`)).body).toMatchObject([
      { id: made.body.id, status: 'NEW' },
    ]);

    // Only their own requests.
    expect((await stranger.get('/portal/requests')).body).toEqual([]);
    expect((await stranger.get(`/portal/requests/${made.body.id}/again`)).status).toBe(404);

    // Booked by the office: the customer sees the bilty.
    const b = await ops.post('/bilties', {
      branchId,
      mode: 'RAIL',
      biltyDate: '2026-11-13',
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      consignor: { partyId: patel.id, name: patel.name },
      consignee: { name: 'Kolkata Buyer' },
      packages: 4,
      actualWeightGrams: 40_000,
      chargeableWeightGrams: 40_000,
      rateBasis: 'FIXED',
      fixedAmountPaise: 80_000,
      paymentType: 'PAID',
      deliveryType: 'STATION',
      riskType: 'OWNER',
      requirementId: made.body.id,
    });
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    const [mine] = (await customer.get('/portal/requests')).body;
    expect(mine).toMatchObject({
      status: 'BOOKED',
      biltyId: b.body.id,
      biltyNumber: b.body.number,
    });
    expect((await customer.get(`/portal/bilties/${b.body.id}`)).status).toBe(200);
  });

  it('takes many bookings from one file, each a request for the office', async () => {
    const made = await admin.post(`/parties/${patel.id}/portal-users`, {
      name: 'Asha',
      email: 'asha@patel.test',
    });
    const customer = await portalLogin('asha@patel.test', made.body.temporaryPassword);
    const row = (goods: string) => ({
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      packages: 2,
      weightGrams: 20_000,
      goods,
      receiverName: 'Kolkata Buyer',
      acceptTerms: true,
    });
    // A station that isn't ours refuses the whole file; nothing is made.
    expect(
      (
        await customer.post('/portal/requests/bulk', {
          rows: [row('Cloth'), { ...row('Tiles'), destinationStationId: other.id }],
        })
      ).status,
    ).toBe(400);
    expect((await customer.get('/portal/requests')).body).toHaveLength(0);
    expect((await customer.post('/portal/requests/bulk', { rows: [] })).status).toBe(400);
    expect(
      (await customer.post('/portal/requests/bulk', { rows: Array(101).fill(row('Cloth')) }))
        .status,
    ).toBe(400);

    const sent = await customer.post('/portal/requests/bulk', {
      rows: [row('Cloth'), row('Tiles'), row('Pipes')],
    });
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    expect(sent.body.map((r: { goods: string }) => r.goods)).toEqual(['Cloth', 'Tiles', 'Pipes']);
    // Each lands with the office as its own new requirement from the portal, for this customer.
    const office = (await ops.get('/requirements?status=NEW&source=PORTAL')).body;
    expect(office).toHaveLength(3);
    expect(new Set(office.map((r: { partyId: string }) => r.partyId))).toEqual(new Set([patel.id]));
  });

  it('shows a customer their own bills', async () => {
    const credit = (
      await admin.post('/parties', {
        name: 'Credit Buyer',
        isCreditCustomer: true,
        creditCycle: 'MONTHLY',
      })
    ).body;
    const tbb = (
      await bilty(credit, { name: 'Kolkata Buyer' }, { paymentType: 'TBB', billTo: 'CONSIGNOR' })
    ).body;
    expect(tbb.id, JSON.stringify(tbb)).toBeTruthy();
    const bill = await admin.post('/invoices', {
      branchId,
      partyId: credit.id,
      invoiceDate: '2026-11-13',
      periodFrom: '2026-11-01',
      periodTo: '2026-11-30',
      dueInDays: 15,
      biltyIds: [tbb.id],
    });
    expect(bill.status, JSON.stringify(bill.body)).toBe(201);

    const login = async (party: { id: string }, email: string) => {
      const made = await admin.post(`/parties/${party.id}/portal-users`, {
        name: 'Someone',
        email,
      });
      return portalLogin(email, made.body.temporaryPassword);
    };
    const customer = await login(credit, 'pay@credit.test');
    const stranger = await login(patel, 'asha@patel.test');

    const list = (await customer.get('/portal/bills')).body;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ number: bill.body.number, duePaise: tbb.totals.balancePaise });
    const one = (await customer.get(`/portal/bills/${bill.body.id}`)).body;
    expect(one).toMatchObject({
      invoice: { number: bill.body.number, party: { id: credit.id } },
      company: { legalName: expect.any(String) },
    });
    // Someone else's bill doesn't exist for them.
    expect((await stranger.get('/portal/bills')).body).toEqual([]);
    expect((await stranger.get(`/portal/bills/${bill.body.id}`)).status).toBe(404);
  });

  it('keeps pickup places for each customer, seen only by them', async () => {
    const login = async (party: { id: string }, email: string) => {
      const made = await admin.post(`/parties/${party.id}/portal-users`, {
        name: 'Someone',
        email,
      });
      return portalLogin(email, made.body.temporaryPassword);
    };
    const customer = await login(patel, 'asha@patel.test');
    const stranger = await login(other, 'x@else.test');

    const place = { label: 'Rajkot godown', address: '5 Market Yard, Rajkot', pincode: '360001' };
    expect((await customer.post('/portal/addresses', { ...place, pincode: '12345' })).status).toBe(
      400,
    );
    expect(
      (await customer.post('/portal/addresses', { ...place, contactMobile: '12345' })).status,
    ).toBe(400);
    const made = await customer.post('/portal/addresses', {
      ...place,
      contactName: 'Ramesh',
      contactMobile: '9876500000',
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body).toMatchObject({ ...place, contactName: 'Ramesh' });
    expect((await customer.get('/portal/addresses')).body).toHaveLength(1);
    // The office sees the same places on the customer's page.
    expect((await ops.get(`/parties/${patel.id}/addresses`)).body).toMatchObject([
      { label: 'Rajkot godown' },
    ]);

    // Theirs only: another customer neither sees nor removes it.
    expect((await stranger.get('/portal/addresses')).body).toEqual([]);
    expect((await stranger.del(`/portal/addresses/${made.body.id}`)).status).toBe(404);
    expect((await customer.del(`/portal/addresses/${made.body.id}`)).status).toBe(204);
    expect((await customer.get('/portal/addresses')).body).toEqual([]);
  });
});
