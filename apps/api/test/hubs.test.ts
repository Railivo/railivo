import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase, roleIds } from './helpers';

let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Awaited<ReturnType<typeof loginAs>>;
let ops: Awaited<ReturnType<typeof loginAs>>;
let other: Awaited<ReturnType<typeof loginAs>>;
let branchId: string;
let st: Record<string, string>;
let agents: Record<string, string>;
let hubId: string;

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
    await admin.post('/branches', { code: 'RJT', name: 'Rajkot', city: 'Rajkot', stateCode: '24' })
  ).body.id;
  st = {};
  for (const [code, city] of [
    ['RJT', 'Rajkot'],
    ['ADI', 'Ahmedabad'],
    ['SBT', 'Ahmedabad'],
    ['HWH', 'Kolkata'],
  ]) {
    st[code as string] = (
      await admin.post('/stations', { code, name: code, cityName: city })
    ).body.id;
  }
  await admin.post('/rates', {
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    ratePerKgPaise: 2000,
  });
  await admin.post('/rates', {
    originStationId: st.ADI,
    destinationStationId: st.HWH,
    ratePerKgPaise: 1800,
  });
  const roles = await roleIds(admin);
  agents = {};
  for (const [key, stations] of [
    ['AHM', []],
    ['RJT', [st.RJT]],
  ] as const) {
    agents[key] = (
      await admin.post('/agents', {
        name: `${key} Agent`,
        phone: '9999999999',
        stationIds: stations,
      })
    ).body.id;
    await admin.post('/users', {
      name: `${key} Login`,
      email: `${key.toLowerCase()}@naad.example`,
      accessRoleId: roles.AGENT,
      agentId: agents[key],
      password: 'temporary-123',
    });
  }
  const hub = await admin.post('/hubs', {
    name: 'Ahmedabad',
    branchId,
    stationIds: [st.ADI, st.SBT],
    agentIds: [agents.AHM],
  });
  expect(hub.status, JSON.stringify(hub.body)).toBe(201);
  hubId = hub.body.id;
});

async function bilty(from: string) {
  const res = await ops.post('/bilties', {
    branchId,
    mode: 'RAIL',
    biltyDate: '2026-10-20',
    originStationId: st[from],
    destinationStationId: st.HWH,
    consignor: { name: 'Sender', mobile: '9876500001' },
    consignee: { name: 'Receiver', mobile: '9830000001' },
    packages: 3,
    actualWeightGrams: 10000,
    chargeableWeightGrams: 10000,
    rateBasis: 'PER_KG',
    paymentType: 'TO_PAY',
    deliveryType: 'STATION',
    riskType: 'OWNER',
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { id: string; number: string };
}

async function agent(key: string) {
  const token = (
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        tenantSlug: 'naad',
        email: `${key.toLowerCase()}@naad.example`,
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

describe('loading through a hub', () => {
  it('follows bilties from Rajkot to the Ahmedabad hub and onto a Sabarmati train', async () => {
    const fromRajkot = await bilty('RJT');
    const fromAhmedabad = await bilty('ADI');

    // Ops sends both to the hub.
    expect((await ops.get(`/hub-dispatches/dispatchable?branchId=${branchId}`)).body).toHaveLength(
      2,
    );
    const sent = await ops.post('/hub-dispatches', {
      branchId,
      hubId,
      agentId: agents.AHM,
      sentOn: '2026-10-20',
      vehicleNumber: 'gj03ab1234',
      driverMobile: '98765 43210',
      biltyIds: [fromRajkot.id, fromAhmedabad.id],
    });
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    const dispatch = sent.body;
    expect(dispatch).toMatchObject({
      number: 'NL/RJT/DSP/26-27/0001',
      status: 'SENT',
      vehicleNumber: 'GJ03AB1234',
    });
    expect((await ops.get(`/hub-dispatches/dispatchable?branchId=${branchId}`)).body).toHaveLength(
      0,
    );
    expect((await ops.get(`/bilties/${fromRajkot.id}`)).body.hub).toMatchObject({
      dispatchNumber: dispatch.number,
      hubName: 'Ahmedabad',
      receivedAt: null,
    });

    // While on the way it can't go on a Rajkot load, and can't be cancelled.
    const rjtLoad = (await ops.post('/loads', { branchId, originStationId: st.RJT })).body;
    expect((await ops.get(`/loads/${rjtLoad.id}/eligible-bilties`)).body).toHaveLength(0);
    expect(
      (await ops.post(`/loads/${rjtLoad.id}/bilties`, { biltyIds: [fromRajkot.id] })).status,
    ).toBe(400);
    expect(
      (await admin.post(`/bilties/${fromRajkot.id}/cancel`, { reason: 'Customer cancelled' }))
        .status,
    ).toBe(400);

    // The loading agent sees it and confirms one parcel arrived; the other is short.
    const ahm = await agent('AHM');
    expect((await ahm.get('/agent/hub')).body.map((h: { name: string }) => h.name)).toEqual([
      'Ahmedabad',
    ]);
    expect((await ahm.get('/agent/hub/dispatches')).body).toHaveLength(1);
    const rjt = await agent('RJT');
    expect((await rjt.get(`/agent/hub/dispatches/${dispatch.id}`)).status).toBe(404);
    const received = await ahm.post(`/agent/hub/dispatches/${dispatch.id}/receive`, {
      biltyIds: [fromRajkot.id],
    });
    expect(received.status, JSON.stringify(received.body)).toBe(200);
    expect(received.body).toMatchObject({ status: 'RECEIVED', totals: { received: 1, loaded: 0 } });

    // The agent makes a Sabarmati load from what is at the hub, booked with the railway.
    const short = await ahm.post('/agent/hub/loads', {
      hubId,
      originStationId: st.SBT,
      bookingType: 'RAILWAY',
      biltyIds: [fromAhmedabad.id],
    });
    expect(short.status).toBe(400);
    const hubLoad = await ahm.post('/agent/hub/loads', {
      hubId,
      originStationId: st.SBT,
      destinationStationId: st.HWH,
      bookingType: 'RAILWAY',
      pwbNumber: 'PWB-1',
      biltyIds: [fromRajkot.id],
    });
    expect(hubLoad.status, JSON.stringify(hubLoad.body)).toBe(201);
    expect(hubLoad.body).toMatchObject({
      number: 'NL/RJT/LOAD/26-27/0002',
      bookingType: 'RAILWAY',
      originAgent: { id: agents.AHM },
      totals: { bilties: 1 },
    });
    expect(hubLoad.body.bilties[0].dispatchNumber).toBe(dispatch.number);
    expect((await ahm.post(`/agent/loads/${hubLoad.body.id}/loaded`, {})).status).toBe(200);

    // The short parcel arrives later and goes on an Ahmedabad load from the office.
    await ops.post(`/hub-dispatches/${dispatch.id}/receive`, {});
    const adiLoad = (
      await ops.post('/loads', { branchId, originStationId: st.ADI, bookingType: 'LEASE' })
    ).body;
    expect(
      (await ops.get(`/loads/${adiLoad.id}/eligible-bilties`)).body.map(
        (b: { id: string }) => b.id,
      ),
    ).toEqual([fromAhmedabad.id]);
    await ops.post(`/loads/${adiLoad.id}/bilties`, { biltyIds: [fromAhmedabad.id] });
    expect((await ops.get(`/hub-dispatches/${dispatch.id}`)).body.status).toBe('CLOSED');

    // Taking it off the load puts it back at the hub and reopens the dispatch.
    await ops.delete(`/loads/${adiLoad.id}/bilties/${fromAhmedabad.id}`);
    expect((await ops.get(`/hub-dispatches/${dispatch.id}`)).body.status).toBe('RECEIVED');

    // History shows the hub steps; public tracking only shows statuses.
    const events = (await ops.get(`/bilties/${fromRajkot.id}/events`)).body.map(
      (e: { label: string | null; toStatus: string }) => e.label ?? e.toStatus,
    );
    expect(events).toEqual([
      'LR_GENERATED',
      'Sent to Ahmedabad hub',
      'Received at Ahmedabad hub',
      'MANIFESTED',
      'HANDED_TO_RAIL',
    ]);

    // The follow-up report lists what is still waiting at the hub.
    const reportRes = await admin.get('/reports/sent-to-hubs');
    expect(reportRes.status, JSON.stringify(reportRes.body)).toBe(200);
    const report = reportRes.body;
    expect(report.rows.map((r: { number: string; where: string }) => [r.number, r.where])).toEqual([
      [fromAhmedabad.number, 'At the hub'],
    ]);
    expect((await other.get(`/hub-dispatches/${dispatch.id}`)).status).toBe(404);
  });

  it('takes bilties off, cancels before arrival and makes follow-up tasks', async () => {
    const a = await bilty('RJT');
    const b = await bilty('RJT');
    const d = (
      await ops.post('/hub-dispatches', {
        branchId,
        hubId,
        sentOn: '2026-10-20',
        biltyIds: [a.id, b.id],
      })
    ).body;
    expect(
      (
        await ops.post('/hub-dispatches', {
          branchId,
          hubId,
          sentOn: '2026-10-20',
          biltyIds: [a.id],
        })
      ).status,
    ).toBe(400);

    // Rule tasks: the dispatch isn't received yet; neither bilty is "waiting for a load".
    await admin.get('/office-tasks?view=all'); // creates the standard rules
    await prisma.taskRule.updateMany({ data: { conditions: { minAgeHours: 0 } } });
    const tasks = (await admin.get('/office-tasks?view=all')).body as { title: string }[];
    const titles = tasks.map((t) => t.title);
    expect(titles).toContain(`Check ${d.number} reached the hub`);
    expect(titles.filter((t) => t.startsWith('Put '))).toEqual([]);

    const off = await ops.delete(`/hub-dispatches/${d.id}/bilties/${a.id}`);
    expect(off.body.totals.bilties).toBe(1);
    expect((await ops.get(`/bilties/${a.id}`)).body.hub).toBeNull();

    // Cancelling is allowed before anything arrives.
    const cancelled = await admin.post(`/hub-dispatches/${d.id}/cancel`);
    expect(cancelled.body.status).toBe('CANCELLED');
    expect((await ops.get(`/hub-dispatches/dispatchable?branchId=${branchId}`)).body).toHaveLength(
      2,
    );

    // A received dispatch can't be cancelled.
    const d2 = (
      await ops.post('/hub-dispatches', { branchId, hubId, sentOn: '2026-10-20', biltyIds: [b.id] })
    ).body;
    await ops.post(`/hub-dispatches/${d2.id}/receive`, {});
    expect((await admin.post(`/hub-dispatches/${d2.id}/cancel`)).status).toBe(400);
    const after = (await admin.get('/office-tasks?view=all')).body as { title: string }[];
    expect(after.map((t) => t.title)).toContain(`Follow up loading of ${b.number} at the hub`);
  });
});
