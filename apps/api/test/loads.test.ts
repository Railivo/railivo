import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase, roleIds } from './helpers';

const NAAD_GSTIN = '24HNBPK4914G2Z4';

let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Awaited<ReturnType<typeof loginAs>>;
let ops: Awaited<ReturnType<typeof loginAs>>;
let other: Awaited<ReturnType<typeof loginAs>>;
let branchId: string;
let st: Record<string, string>;
let agents: Record<string, string>;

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
  ops = await loginAs(app, prisma, naad, ['OPS']);
  other = await loginAs(app, prisma, partner, ['ADMIN']);

  branchId = (
    await admin.post('/branches', {
      code: 'RJT',
      name: 'Rajkot',
      city: 'Rajkot',
      stateCode: '24',
      gstin: NAAD_GSTIN,
    })
  ).body.id;
  st = {};
  for (const [code, city] of [
    ['RJT', 'Rajkot'],
    ['HWH', 'Kolkata'],
    ['DEE', 'Delhi'],
    ['ADI', 'Ahmedabad'],
  ]) {
    st[code as string] = (
      await admin.post('/stations', { code, name: code, cityName: city })
    ).body.id;
  }
  for (const to of ['HWH', 'DEE']) {
    await admin.post('/rates', {
      originStationId: st.RJT,
      destinationStationId: st[to],
      ratePerKgPaise: 2000,
    });
  }
  agents = {};
  const roles = await roleIds(admin);
  for (const code of ['RJT', 'HWH', 'DEE']) {
    agents[code] = (
      await admin.post('/agents', {
        name: `${code} Agent`,
        phone: '9999999999',
        stationIds: [st[code]],
      })
    ).body.id;
    await admin.post('/users', {
      name: `${code} Agent Login`,
      email: `${code.toLowerCase()}@naad.example`,
      accessRoleId: roles.AGENT,
      agentId: agents[code],
      password: 'temporary-123',
    });
  }
});

async function bilty(to: string, extra: Record<string, unknown> = {}) {
  const res = await ops.post('/bilties', {
    branchId,
    mode: 'RAIL',
    biltyDate: '2026-10-19',
    originStationId: st.RJT,
    destinationStationId: st[to],
    consignor: { name: 'Sender', mobile: '9876500001' },
    consignee: { name: `Receiver ${to}`, mobile: '9830000001' },
    packages: 2,
    actualWeightGrams: 10000,
    chargeableWeightGrams: 10000,
    rateBasis: 'PER_KG',
    paymentType: 'TO_PAY',
    deliveryType: 'STATION',
    riskType: 'OWNER',
    ...extra,
  });
  expect(res.status).toBe(201);
  return res.body as { id: string; number: string };
}

async function agent(code: string) {
  const token = (
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        tenantSlug: 'naad',
        email: `${code.toLowerCase()}@naad.example`,
        password: 'temporary-123',
      })
  ).body.accessToken as string;
  const server = app.getHttpServer();
  return {
    get: (path: string) => request(server).get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, body?: object) =>
      request(server)
        .post(path)
        .set('Authorization', `Bearer ${token}`)
        .send(body ?? {}),
  };
}

async function newLoad(extra: Record<string, unknown> = {}) {
  const res = await ops.post('/loads', {
    branchId,
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    originAgentId: agents.RJT,
    destinationAgentId: agents.HWH,
    ...extra,
  });
  expect(res.status).toBe(201);
  return res.body as { id: string; number: string };
}

describe('loads', () => {
  it('numbers loads per branch and financial year', async () => {
    const a = await newLoad({ departureDate: '2026-10-19' });
    const b = await newLoad({ departureDate: '2026-10-20' });
    const c = await newLoad({ departureDate: '2027-04-02' });
    expect([a.number, b.number, c.number]).toEqual([
      'NL/RJT/LOAD/26-27/0001',
      'NL/RJT/LOAD/26-27/0002',
      'NL/RJT/LOAD/27-28/0001',
    ]);
  });

  it('follows a bilty from booking to received, recording who did each step', async () => {
    const b1 = await bilty('HWH', { ewayBillNumber: '123456789012' });
    const b2 = await bilty('HWH');
    const load = await newLoad();

    const eligible = (await ops.get(`/loads/${load.id}/eligible-bilties`)).body;
    expect(eligible.map((e: { number: string }) => e.number).sort()).toEqual(
      [b1.number, b2.number].sort(),
    );

    let res = await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [b1.id, b2.id] });
    expect(res.body.totals).toMatchObject({ bilties: 2, packages: 4 });
    expect(res.body.bilties.every((b: { status: string }) => b.status === 'MANIFESTED')).toBe(true);

    // The origin agent reports loading before the train number is known.
    const rjt = await agent('RJT');
    res = await rjt.post(`/agent/loads/${load.id}/loaded`, { note: 'Loaded in SLR' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('LOADED');

    // First ops task: enter the train number.
    expect(
      (await ops.get('/tasks')).body.needsTrainNumber.map((l: { id: string }) => l.id),
    ).toEqual([load.id]);
    expect((await ops.post(`/loads/${load.id}/departed`, {})).status).toBe(400);
    await ops.put(`/loads/${load.id}`, {
      branchId,
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      trainNumber: '22957',
      originAgentId: agents.RJT,
      destinationAgentId: agents.HWH,
    });
    expect((await ops.get('/tasks')).body.needsTrainNumber).toEqual([]);
    expect((await ops.get(`/bilties/${b1.id}`)).body.vehicleNumber).toBe('22957');

    // E-way bill reminder for the bilty that has one.
    expect(
      (await ops.get('/tasks')).body.ewayPending.map((b: { number: string }) => b.number),
    ).toEqual([b1.number]);
    expect((await ops.post('/bilties/eway-updated', { biltyIds: [b1.id] })).status).toBe(204);
    expect((await ops.get('/tasks')).body.ewayPending).toEqual([]);

    expect((await ops.post(`/loads/${load.id}/departed`, {})).body.status).toBe('IN_TRANSIT');

    // The Delhi agent has nothing to do with this load; the Howrah agent receives it.
    const dee = await agent('DEE');
    expect((await dee.post(`/agent/loads/${load.id}/arrived`)).status).toBe(403);
    const hwh = await agent('HWH');
    expect((await hwh.post(`/agent/loads/${load.id}/arrived`)).body.status).toBe('ARRIVED');
    expect((await ops.get('/tasks')).body.arrivedNotReceived).toHaveLength(2);
    res = await hwh.post(`/agent/loads/${load.id}/receive`, { biltyIds: [b1.id] });
    expect(res.body.bilties.find((b: { id: string }) => b.id === b1.id).status).toBe(
      'RECEIVED_AT_DESTINATION',
    );

    const events = (await ops.get(`/bilties/${b1.id}/events`)).body as {
      toStatus: string;
      source: string;
      actorName: string;
    }[];
    expect(events.map((e) => `${e.toStatus}:${e.source}`)).toEqual([
      'LR_GENERATED:OFFICE',
      'MANIFESTED:OFFICE',
      'HANDED_TO_RAIL:AGENT',
      'IN_TRANSIT:OFFICE',
      'ARRIVED_AT_DESTINATION:AGENT',
      'RECEIVED_AT_DESTINATION:AGENT',
    ]);
    expect(events[2]?.actorName).toBe('RJT Agent Login');
    const agentWork = await prisma.biltyEvent.count({ where: { agentId: agents.HWH } });
    expect(agentWork).toBe(3); // arrived for both bilties, received for b1
  });

  it('only takes issued rail bilties from the load station, and only before loading', async () => {
    const load = await newLoad();
    const b = await bilty('DEE');
    await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [b.id] });
    expect((await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [b.id] })).status).toBe(400);

    const other = await newLoad({ originStationId: st.ADI, destinationStationId: st.HWH });
    const b2 = await bilty('HWH');
    const wrongStation = await ops.post(`/loads/${other.id}/bilties`, { biltyIds: [b2.id] });
    expect(wrongStation.status).toBe(400);
    expect(wrongStation.body.message).toMatch(/not booked from this load's station/);

    await ops.post(`/loads/${load.id}/loaded`, { reportedBy: 'Leaseholder by phone' });
    expect((await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [b2.id] })).status).toBe(400);
    expect((await ops.delete(`/loads/${load.id}/bilties/${b.id}`)).status).toBe(400);
  });

  it('removing a bilty or cancelling a load puts bilties back to waiting', async () => {
    const b = await bilty('HWH');
    const load = await newLoad();
    await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [b.id] });

    // A bilty on a load must come off it before it can be cancelled.
    const cancelOnLoad = await admin.post(`/bilties/${b.id}/cancel`, {
      reason: 'Customer cancelled',
    });
    expect(cancelOnLoad.status).toBe(400);
    expect(cancelOnLoad.body.message).toMatch(/Remove it from the load first/);

    await ops.delete(`/loads/${load.id}/bilties/${b.id}`);
    expect((await ops.get(`/bilties/${b.id}`)).body).toMatchObject({
      status: 'LR_GENERATED',
      load: null,
    });

    await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [b.id] });
    expect((await ops.post(`/loads/${load.id}/cancel`)).body.status).toBe('CANCELLED');
    expect((await ops.get(`/bilties/${b.id}`)).body.status).toBe('LR_GENERATED');
  });

  it('cannot be marked loaded while empty, and agents only act at their stations', async () => {
    const load = await newLoad();
    expect((await ops.post(`/loads/${load.id}/loaded`, { reportedBy: 'Agent' })).status).toBe(400);
    const b = await bilty('HWH');
    await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [b.id] });
    const hwh = await agent('HWH');
    expect((await hwh.post(`/agent/loads/${load.id}/loaded`)).status).toBe(403);
    expect((await (await agent('DEE')).get(`/agent/loads/${load.id}`)).status).toBe(404);
    expect((await hwh.get('/agent/loads')).body.map((l: { id: string }) => l.id)).toEqual([
      load.id,
    ]);
  });

  it("keeps each company's loads apart", async () => {
    const load = await newLoad();
    expect((await other.get(`/loads/${load.id}`)).status).toBe(404);
    expect((await other.get('/loads')).body).toEqual([]);
  });
});

describe('public tracking', () => {
  it('shows status to someone with the bilty number and a matching mobile, nothing else', async () => {
    const b = await bilty('HWH');
    const track = (number: string, mobile: string) =>
      request(app.getHttpServer()).post('/public/track/naad').send({ number, mobile });

    const ok = await track(b.number.toLowerCase(), '+91 98300-00001');
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({
      number: b.number,
      from: 'Rajkot',
      to: 'Kolkata',
      status: 'LR_GENERATED',
    });
    expect(JSON.stringify(ok.body)).not.toMatch(/Receiver|Sender|Paise/);

    const wrongMobile = await track(b.number, '9000000000');
    const wrongNumber = await track('NL/RJT/RAIL/26-27/9999', '9830000001');
    expect(wrongMobile.status).toBe(404);
    expect(wrongNumber.status).toBe(404);
    expect(wrongMobile.body.message).toBe(wrongNumber.body.message);

    expect(
      (
        await request(app.getHttpServer())
          .post('/public/track/partner')
          .send({ number: b.number, mobile: '9830000001' })
      ).status,
    ).toBe(404);
  });
});
