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
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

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
  ]) {
    st[code as string] = (
      await admin.post('/stations', { code, name: code, cityName: city })
    ).body.id;
  }
  const roles = await roleIds(admin);
  agents = {};
  for (const key of ['AHM', 'RJT']) {
    agents[key] = (
      await admin.post('/agents', { name: `${key} Agent`, phone: '9999999999', stationIds: [] })
    ).body.id;
    await admin.post('/users', {
      name: `${key} Login`,
      email: `${key.toLowerCase()}@naad.example`,
      accessRoleId: roles.AGENT,
      agentId: agents[key],
      password: 'temporary-123',
    });
  }
  hubId = (
    await admin.post('/hubs', {
      name: 'Ahmedabad',
      branchId,
      stationIds: [st.ADI, st.SBT],
      agentIds: [agents.AHM],
    })
  ).body.id;
});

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

const charge = (d: Record<string, unknown>) => ({
  agentId: agents.AHM,
  type: 'Labour / hamali',
  amountPaise: 50_000,
  chargedOn: today,
  ...d,
});

describe('loading charges and payments', () => {
  it('takes charges from the agent and the office, approves them and pays oldest first', async () => {
    const sbtLoad = (await ops.post('/loads', { branchId, originStationId: st.SBT })).body;
    const rjtLoad = (await ops.post('/loads', { branchId, originStationId: st.RJT })).body;
    const ahm = await agent('AHM');
    const rjt = await agent('RJT');

    // The loading agent enters labour on a load at their hub; it waits for approval.
    const fromAgent = await ahm.post('/agent/loading-charges', charge({ loadId: sbtLoad.id }));
    expect(fromAgent.status, JSON.stringify(fromAgent.body)).toBe(201);
    expect(fromAgent.body).toMatchObject({
      status: 'PENDING',
      source: 'AGENT',
      amountPaise: 50_000,
    });
    // Not on loads elsewhere, not for another agent, only the company's charge types.
    expect((await ahm.post('/agent/loading-charges', charge({ loadId: rjtLoad.id }))).status).toBe(
      403,
    );
    expect((await rjt.post('/agent/loading-charges', charge({ loadId: sbtLoad.id }))).status).toBe(
      403,
    );
    expect(
      (await ahm.post('/agent/loading-charges', charge({ loadId: sbtLoad.id, type: 'Tea' })))
        .status,
    ).toBe(400);

    // Ops can enter a charge but not approve it; an admin's own entries are approved at once.
    const fromOps = await ops.post(
      '/loading-charges',
      charge({ loadId: sbtLoad.id, type: 'Local cartage', amountPaise: 30_000 }),
    );
    expect(fromOps.body.status).toBe('PENDING');
    expect(
      (await ops.post('/loading-charges/approve', { chargeIds: [fromOps.body.id] })).status,
    ).toBe(403);
    const fromAdmin = await admin.post(
      '/loading-charges',
      charge({
        loadId: sbtLoad.id,
        type: 'Railway freight',
        amountPaise: 100_000,
        note: 'PWB 123',
      }),
    );
    expect(fromAdmin.body).toMatchObject({
      status: 'APPROVED',
      approvedByName: expect.any(String),
    });

    // The office approves the labour and turns down the cartage.
    expect(
      (await admin.post('/loading-charges/approve', { chargeIds: [fromAgent.body.id] })).status,
    ).toBe(200);
    const rejected = await admin.post(`/loading-charges/${fromOps.body.id}/reject`, {
      reason: 'Included in freight',
    });
    expect(rejected.body.status).toBe('REJECTED');

    let [bal] = (await admin.get('/loading-agents')).body.filter(
      (b: { agent: { id: string } }) => b.agent.id === agents.AHM,
    );
    expect(bal).toMatchObject({
      approvedPaise: 150_000,
      paidPaise: 0,
      balancePaise: 150_000,
      pendingCount: 0,
    });

    // Paying ₹1,200 settles the oldest charge (₹500 labour) and part of the freight.
    expect(
      (
        await admin.post('/loading-payments', {
          agentId: agents.AHM,
          amountPaise: 200_000,
          paidOn: today,
          mode: 'UPI',
        })
      ).status,
    ).toBe(400);
    const paid = await admin.post('/loading-payments', {
      agentId: agents.AHM,
      amountPaise: 120_000,
      paidOn: today,
      mode: 'UPI',
      reference: 'UTR-1',
    });
    expect(paid.status, JSON.stringify(paid.body)).toBe(201);
    const after = (await admin.get(`/loading-charges?agentId=${agents.AHM}`)).body as {
      id: string;
      paidPaise: number;
    }[];
    expect(after.find((c) => c.id === fromAgent.body.id)?.paidPaise).toBe(50_000);
    expect(after.find((c) => c.id === fromAdmin.body.id)?.paidPaise).toBe(70_000);
    // A charge with money paid on it can't be withdrawn.
    expect(
      (await admin.post(`/loading-charges/${fromAdmin.body.id}/reject`, { reason: 'Mistake' }))
        .status,
    ).toBe(400);

    // The statement for the current period: charges, the payment and what is still owed.
    const statement = (await admin.get(`/loading-agents/${agents.AHM}/statement`)).body;
    expect(statement).toMatchObject({
      openingPaise: 0,
      closingPaise: 30_000,
      billingCycle: 'MONTHLY',
    });
    expect(statement.lines.map((l: { kind: string }) => l.kind)).toEqual([
      'CHARGE',
      'CHARGE',
      'PAYMENT',
    ]);
    expect(statement.byType).toEqual(
      expect.arrayContaining([
        { type: 'Labour / hamali', amountPaise: 50_000 },
        { type: 'Railway freight', amountPaise: 100_000 },
      ]),
    );

    // The agent sees the same balance; cancelling the payment makes the charges owed again.
    expect((await ahm.get('/agent/loading-charges')).body.balancePaise).toBe(30_000);
    expect(
      (await ops.post(`/loading-payments/${paid.body.id}/cancel`, { reason: 'Wrong agent' }))
        .status,
    ).toBe(403);
    await admin.post(`/loading-payments/${paid.body.id}/cancel`, { reason: 'Entered twice' });
    [bal] = (await admin.get('/loading-agents')).body;
    expect(bal.balancePaise).toBe(150_000);

    // Weekly billing changes the statement period.
    await admin.put(`/loading-agents/${agents.AHM}`, { billingCycle: 'WEEKLY' });
    expect((await admin.get(`/loading-agents/${agents.AHM}/statement`)).body.billingCycle).toBe(
      'WEEKLY',
    );

    // Report and other tenants.
    const report = (await admin.get(`/reports/loading-charges?from=${today}&to=${today}`)).body;
    expect(report.totals.amount).toBe(150_000);
    expect((await other.get(`/loading-agents/${agents.AHM}/statement`)).status).toBe(404);
  });

  it('charges a dispatch and reminds the office to approve', async () => {
    const b = (
      await ops.post('/bilties', {
        branchId,
        mode: 'RAIL',
        biltyDate: today,
        originStationId: st.RJT,
        destinationStationId: st.ADI,
        consignor: { name: 'Sender' },
        consignee: { name: 'Receiver' },
        packages: 1,
        actualWeightGrams: 5000,
        chargeableWeightGrams: 5000,
        rateBasis: 'FIXED',
        fixedAmountPaise: 100_000,
        paymentType: 'PAID',
        deliveryType: 'STATION',
        riskType: 'OWNER',
      })
    ).body;
    const d = (
      await ops.post('/hub-dispatches', { branchId, hubId, sentOn: today, biltyIds: [b.id] })
    ).body;
    const ahm = await agent('AHM');
    const c = await ahm.post(
      '/agent/loading-charges',
      charge({ dispatchId: d.id, type: 'Local cartage' }),
    );
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    expect((await ops.get(`/loading-charges?dispatchId=${d.id}`)).body).toHaveLength(1);

    await admin.get('/office-tasks?view=all');
    const tasks = (await admin.get('/office-tasks?view=all')).body as {
      title: string;
      link: { href: string } | null;
    }[];
    const task = tasks.find((t) => t.title === 'Approve loading charges from AHM Agent');
    expect(task?.link?.href).toBe(`/admin/loading-agents/${agents.AHM}`);
  });
});
