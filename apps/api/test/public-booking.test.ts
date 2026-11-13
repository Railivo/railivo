import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let ops: Client;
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
  const admin = await loginAs(app, prisma, naad, ['ADMIN']);
  ops = await loginAs(app, prisma, naad, ['OPS']);
  st = {};
  for (const code of ['RJT', 'HWH', 'NDLS'])
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
  // ₹25/kg with a ₹500 minimum.
  await admin.post('/rates', {
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    ratePerKgPaise: 2500,
    minChargePaise: 50_000,
  });
});

const api = () => request(app.getHttpServer());

const booking = (extra: Record<string, unknown> = {}) => ({
  originStationId: st.RJT,
  destinationStationId: st.HWH,
  packages: 2,
  weightGrams: 42_000,
  goods: 'Machine parts',
  declaredValuePaise: 2_500_000,
  pickup: true,
  pickupAddress: '5 Market Yard, Rajkot',
  pickupPincode: '360001',
  name: 'Asha Mehta',
  mobile: '98765 43210',
  receiverName: 'Kolkata Traders',
  receiverMobile: '9830000001',
  acceptTerms: true,
  ...extra,
});

describe('online booking', () => {
  it('shows stations and an estimate, and a request lands with the office as New', async () => {
    const stations = (await api().get('/public/stations/naad')).body;
    expect(stations.map((s: { code: string }) => s.code)).toEqual(['HWH', 'NDLS', 'RJT']);
    expect((await api().get('/public/stations/nobody')).status).toBe(404);

    const quote = (w: number, to = st.HWH) =>
      api()
        .post('/public/quote/naad')
        .send({ originStationId: st.RJT, destinationStationId: to, weightGrams: w });
    expect((await quote(42_000)).body).toEqual({
      estimate: { chargeableKg: 42, freightPaise: 105_000, minChargeApplied: false },
    });
    expect((await quote(5_000)).body.estimate).toMatchObject({
      freightPaise: 50_000,
      minChargeApplied: true,
    });
    expect((await quote(5_000, st.NDLS)).body).toEqual({ estimate: null });

    // Checks before anything is saved.
    expect(
      (
        await api()
          .post('/public/book/naad')
          .send(booking({ acceptTerms: false }))
      ).status,
    ).toBe(400);
    expect(
      (
        await api()
          .post('/public/book/naad')
          .send(booking({ destinationStationId: st.RJT }))
      ).status,
    ).toBe(400);
    expect(
      (
        await api()
          .post('/public/book/naad')
          .send(booking({ pickupPincode: '' }))
      ).status,
    ).toBe(400);
    // A bot that fills the hidden field gets nowhere.
    expect(
      (
        await api()
          .post('/public/book/naad')
          .send(booking({ website: 'x' }))
      ).status,
    ).toBe(400);
    expect(await prisma.requirement.count()).toBe(0);

    const made = await api().post('/public/book/naad').send(booking());
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body).toEqual({ number: expect.stringMatching(/\/REQ\/\d{2}-\d{2}\/0001$/) });

    // The office sees it first, as New from the website, with a task to assign it.
    const [r] = (await ops.get('/requirements?status=NEW')).body;
    expect(r).toMatchObject({
      number: made.body.number,
      source: 'WEBSITE',
      status: 'NEW',
      route: 'RJT → HWH',
      customerName: 'Asha Mehta',
      customerMobile: '98765 43210',
      packages: 2,
      weightGrams: 42_000,
      declaredValuePaise: 2_500_000,
      pickup: true,
      pickupPincode: '360001',
      receiverName: 'Kolkata Traders',
      createdByName: 'Website',
      assignee: null,
    });
    const tasks = (await ops.get('/office-tasks?view=all')).body.map(
      (t: { title: string }) => t.title,
    );
    expect(tasks).toContain(`Assign requirement ${made.body.number}`);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'requirement.created' } });
    expect(audit).toMatchObject({ actorUserId: null });
  });

  it('tells the customer where their request is, only with the right mobile', async () => {
    const { number } = (await api().post('/public/book/naad').send(booking())).body;
    const status = (mobile: string, n = number) =>
      api().post('/public/request-status/naad').send({ number: n.toLowerCase(), mobile });

    let res = await status('+91 98765-43210');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      number,
      route: 'RJT → HWH',
      status: 'NEW',
      message: expect.stringContaining('call you'),
      biltyNumber: null,
    });
    // Wrong mobile or number: the same answer, and nothing about the request.
    res = await status('9123456789');
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toContain('RJT');
    expect((await status('9876543210', 'NL/REQ/99-99/9999')).status).toBe(404);
  });
});
