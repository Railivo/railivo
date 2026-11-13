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
let shree: { id: string };
let other: { id: string };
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
  shree = (await admin.post('/leaseholders', { name: 'Shree Leasing', source: 'IREPS' })).body;
  other = (await admin.post('/leaseholders', { name: 'Other Leasing', source: 'IREPS' })).body;
  lease = (
    await admin.post('/leases', {
      leaseholderId: shree.id,
      trainNumber: '22957',
      compartment: 'SLR',
    })
  ).body;
});

async function signIn(email: string, password: string) {
  const res = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ tenantSlug: 'naad', email, password });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  const token = res.body.accessToken as string;
  return {
    user: res.body.user,
    get: (path: string) =>
      request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, body?: object) =>
      request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${token}`).send(body),
  };
}

const loadFor = async (leaseholderId: string, extra: Record<string, unknown> = {}) => {
  const load = (
    await ops.post('/loads', {
      branchId,
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      trainNumber: '22957',
      bookingType: 'LEASE',
      leaseholderId,
      mrNumber: 'MR-1',
      mrAmountPaise: 250_000,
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
      consignor: { name: 'Secret Sender Pvt Ltd' },
      consignee: { name: 'Hidden Buyer' },
      packages: 2,
      actualWeightGrams: 20_000,
      chargeableWeightGrams: 20_000,
      rateBasis: 'FIXED',
      fixedAmountPaise: 123_456,
      paymentType: 'TO_PAY',
      deliveryType: 'STATION',
      riskType: 'OWNER',
    })
  ).body;
  await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [bilty.id] });
  return load;
};

describe('leaseholder login', () => {
  it('shows a leaseholder only the work and loads given to them', async () => {
    // The office makes the login: listing with the masters, making with the users area.
    expect((await ops.get(`/leaseholders/${shree.id}/logins`)).status).toBe(200);
    expect(
      (await ops.post(`/leaseholders/${shree.id}/logins`, { name: 'Raj', email: 'raj@shree.test' }))
        .status,
    ).toBe(403);
    const made = await admin.post(`/leaseholders/${shree.id}/logins`, {
      name: 'Raj Shree',
      email: 'raj@shree.test',
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);

    // Work: one given to Shree (customer not shared), one to someone else.
    const ask = {
      source: 'PHONE',
      mode: 'RAIL',
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      customerName: 'Patel Traders',
      customerMobile: '9876543210',
      packages: 3,
      goods: 'Brass parts',
    };
    const mine = (await ops.post('/requirements', ask)).body;
    await ops.post(`/requirements/${mine.id}/assign`, {
      assigneeType: 'LEASEHOLDER',
      assigneeId: shree.id,
      note: 'Space on 22957?',
    });
    const theirs = (await ops.post('/requirements', ask)).body;
    await ops.post(`/requirements/${theirs.id}/assign`, {
      assigneeType: 'LEASEHOLDER',
      assigneeId: other.id,
    });
    const myLoad = await loadFor(shree.id, { leaseId: lease.id });
    await loadFor(other.id);

    const holder = await signIn('raj@shree.test', made.body.temporaryPassword);
    expect(holder.user).toMatchObject({ leaseholderId: shree.id, roles: ['LEASEHOLDER'] });
    const area = (await holder.get('/leaseholder-area/overview')).body;
    expect(area).toMatchObject({
      leaseholderName: 'Shree Leasing',
      mrThisMonthPaise: 250_000,
      work: [{ number: mine.number, note: 'Space on 22957?', customer: null }],
      loads: [
        {
          number: myLoad.number,
          compartment: 'SLR',
          totals: { bilties: 1, packages: 2, chargeableWeightGrams: 20_000 },
        },
      ],
    });
    const raw = JSON.stringify(area);
    for (const secret of ['Patel', '9876543210', 'Secret Sender', 'Hidden Buyer', '123456']) {
      expect(raw).not.toContain(secret);
    }

    // Nothing of the office, agents or customers.
    for (const path of [
      '/loads',
      '/bilties',
      '/requirements',
      '/portal/overview',
      '/agent/bilties',
    ]) {
      expect((await holder.get(path)).status, path).toBe(403);
    }
    // A switched-off leaseholder record shuts the area.
    await prisma.leaseholder.update({ where: { id: shree.id }, data: { isActive: false } });
    expect((await holder.get('/leaseholder-area/overview')).status).toBe(403);
  });

  it('lets a leaseholder accept work or give it back with a reason', async () => {
    const login = await admin.post(`/leaseholders/${shree.id}/logins`, {
      name: 'Raj Shree',
      email: 'raj@shree.test',
    });
    const holder = await signIn('raj@shree.test', login.body.temporaryPassword);
    const ask = {
      source: 'PHONE',
      mode: 'RAIL',
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      customerName: 'Patel Traders',
      customerMobile: '9876543210',
    };
    const give = async (to: { id: string }) => {
      const r = (await ops.post('/requirements', ask)).body;
      await ops.post(`/requirements/${r.id}/assign`, {
        assigneeType: 'LEASEHOLDER',
        assigneeId: to.id,
      });
      return r;
    };
    const a = await give(shree);
    const b = await give(shree);
    const notMine = await give(other);

    // Accept: stays with them, marked accepted for them and the office.
    expect(
      (await holder.post(`/leaseholder-area/work/${a.id}/respond`, { accept: true })).status,
    ).toBe(204);
    const area = (await holder.get('/leaseholder-area/overview')).body;
    expect(area.work.find((w: { id: string }) => w.id === a.id)).toMatchObject({ accepted: true });
    expect((await ops.get(`/requirements/${a.id}`)).body).toMatchObject({
      status: 'ASSIGNED',
      assigneeResponse: 'ACCEPTED',
    });

    // The office is reminded about work not answered yet, not about accepted work.
    await ops.get('/office-tasks?view=all'); // The standard rules are made on first use.
    await prisma.taskRule.updateMany({
      where: { trigger: 'REQUIREMENT_NOT_ANSWERED' },
      data: {
        conditions: {
          minAgeHours: 0,
          branchIds: [],
          modes: [],
          paymentTypes: [],
          minAmountPaise: 0,
        },
      },
    });
    const chase = (await ops.get('/office-tasks?view=all')).body.map(
      (t: { title: string }) => t.title,
    );
    expect(chase).toContain(`Chase the leaseholder on ${b.number}`);
    expect(chase).not.toContain(`Chase the leaseholder on ${a.number}`);

    // Give back: needs a reason; then it is New again for the office, with the reason.
    expect(
      (await holder.post(`/leaseholder-area/work/${b.id}/respond`, { accept: false })).status,
    ).toBe(400);
    expect(
      (
        await holder.post(`/leaseholder-area/work/${b.id}/respond`, {
          accept: false,
          note: 'No space on 22957 this week',
        })
      ).status,
    ).toBe(204);
    expect((await ops.get(`/requirements/${b.id}`)).body).toMatchObject({
      status: 'NEW',
      assignee: null,
      responseNote: 'Given back by Shree Leasing: No space on 22957 this week',
    });
    const tasks = (await ops.get('/office-tasks?view=all')).body.map(
      (t: { title: string }) => t.title,
    );
    expect(tasks).toContain(`Assign requirement ${b.number}`);
    // Gone from their list; and they can't answer it again, or answer someone else's.
    expect(
      (await holder.get('/leaseholder-area/overview')).body.work.map((w: { id: string }) => w.id),
    ).toEqual([a.id]);
    expect(
      (await holder.post(`/leaseholder-area/work/${b.id}/respond`, { accept: true })).status,
    ).toBe(404);
    expect(
      (await holder.post(`/leaseholder-area/work/${notMine.id}/respond`, { accept: true })).status,
    ).toBe(404);

    // Given to someone else and back: the old answer doesn't carry over.
    await ops.post(`/requirements/${a.id}/assign`, {
      assigneeType: 'LEASEHOLDER',
      assigneeId: other.id,
    });
    await ops.post(`/requirements/${a.id}/assign`, {
      assigneeType: 'LEASEHOLDER',
      assigneeId: shree.id,
    });
    expect((await ops.get(`/requirements/${a.id}`)).body.assigneeResponse).toBeNull();
    const actions = (
      await prisma.auditLog.findMany({
        where: { action: { in: ['requirement.accepted', 'requirement.given_back'] } },
      })
    ).map((x) => x.action);
    expect(actions.sort()).toEqual(['requirement.accepted', 'requirement.given_back']);
  });
});
