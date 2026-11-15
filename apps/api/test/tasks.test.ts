import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase, roleIds } from './helpers';

let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Awaited<ReturnType<typeof loginAs>>;
let ops: Awaited<ReturnType<typeof loginAs>>;
let roles: Record<string, string>;
let branchId: string;
let st: Record<string, string>;
const PASSWORD = 'temporary-123';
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
  admin = await loginAs(app, prisma, naad, ['ADMIN']);
  ops = await loginAs(app, prisma, naad, ['OPS']);
  roles = await roleIds(admin);
  branchId = (
    await admin.post('/branches', { code: 'RJT', name: 'Rajkot', city: 'Rajkot', stateCode: '24' })
  ).body.id;
  st = {};
  for (const code of ['RJT', 'HWH']) {
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
  }
  await admin.post('/rates', {
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    ratePerKgPaise: 2000,
  });
});

async function as(email: string, roleId: string) {
  await admin.post('/users', {
    name: email.split('@')[0],
    email,
    accessRoleId: roleId,
    password: PASSWORD,
  });
  const token = (
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ tenantSlug: 'naad', email, password: PASSWORD })
  ).body.accessToken;
  const server = app.getHttpServer();
  return {
    get: (p: string) => request(server).get(p).set('Authorization', `Bearer ${token}`),
    post: (p: string, b?: object) =>
      request(server)
        .post(p)
        .set('Authorization', `Bearer ${token}`)
        .send(b ?? {}),
  };
}

async function bilty() {
  return (
    await ops.post('/bilties', {
      branchId,
      mode: 'RAIL',
      biltyDate: today,
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      consignor: { name: 'Sender' },
      consignee: { name: 'Receiver' },
      packages: 1,
      actualWeightGrams: 5000,
      chargeableWeightGrams: 5000,
      rateBasis: 'PER_KG',
      paymentType: 'TO_PAY',
      deliveryType: 'STATION',
      riskType: 'OWNER',
    })
  ).body as { id: string; number: string };
}

const titles = (rows: { title: string }[]) => rows.map((r) => r.title);

describe('task rules', () => {
  it('starts with the standard rules and opens and closes tasks as the work is done', async () => {
    const rules = (await admin.get('/task-rules')).body;
    expect(rules).toHaveLength(19);
    expect(rules.find((r: { trigger: string }) => r.trigger === 'LOAD_NEEDS_TRAIN')).toMatchObject({
      enabled: true,
      assigneeRole: { name: 'Operations' },
    });

    const b = await bilty();
    const load = (
      await ops.post('/loads', { branchId, originStationId: st.RJT, destinationStationId: st.HWH })
    ).body;
    await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [b.id] });
    await ops.post(`/loads/${load.id}/loaded`, { reportedBy: 'Agent' });

    const mine = (await ops.get('/office-tasks')).body;
    expect(titles(mine)).toContain(`Enter train number for ${load.number}`);
    const task = mine.find((t: { title: string }) => t.title.startsWith('Enter train'));
    expect(task).toMatchObject({
      priority: 'HIGH',
      link: { type: 'LOAD', href: `/admin/loads/${load.id}` },
    });

    await ops.put(`/loads/${load.id}`, {
      branchId,
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      trainNumber: '22957',
    });
    expect(titles((await ops.get('/office-tasks')).body)).not.toContain(
      `Enter train number for ${load.number}`,
    );
    const done = (await ops.get('/office-tasks?view=done')).body;
    expect(done.find((t: { id: string }) => t.id === task.id)).toMatchObject({
      status: 'DONE',
      completedByName: 'Railivo (work done)',
    });
  });

  it('lets full-access users write their own rules, with conditions and an assignee', async () => {
    const accounts = await as('acc@naad.example', roles.ACCOUNTS as string);
    const me = (await admin.get('/users')).body.find(
      (u: { email: string }) => u.email === 'acc@naad.example',
    );
    expect((await ops.get('/task-rules')).status).toBe(403);

    const rule = await admin.post('/task-rules', {
      name: 'New bookings to check',
      trigger: 'WAITING_FOR_LOAD',
      conditions: { minAgeHours: 0, paymentTypes: ['TO_PAY'] },
      assigneeUserId: me.id,
      dueInHours: 1,
      priority: 'LOW',
      titleTemplate: 'Check {ref} before loading',
    });
    expect(rule.status).toBe(201);
    const b = await bilty();
    expect(titles((await accounts.get('/office-tasks')).body)).toContain(
      `Check ${b.number} before loading`,
    );
    // Assigned to one person: Operations doesn't see it.
    expect(titles((await ops.get('/office-tasks')).body)).not.toContain(
      `Check ${b.number} before loading`,
    );

    // Conditions that don't match open nothing.
    await admin.put(`/task-rules/${rule.body.id}`, {
      ...rule.body,
      conditions: { paymentTypes: ['PAID'] },
    });
    expect(titles((await accounts.get('/office-tasks')).body)).not.toContain(
      `Check ${b.number} before loading`,
    );

    // Switching a rule off withdraws its tasks; standard rules can't be deleted.
    const standard = (await admin.get('/task-rules')).body.find(
      (r: { trigger: string; name: string }) =>
        r.trigger === 'WAITING_FOR_LOAD' && r.name !== 'New bookings to check',
    );
    expect((await admin.delete(`/task-rules/${standard.id}`)).status).toBe(400);
    expect((await admin.delete(`/task-rules/${rule.body.id}`)).status).toBe(204);
  });

  it('moves a task still open past its time up to the escalation role, once', async () => {
    const accounts = await as('acc@naad.example', roles.ACCOUNTS as string);
    const base = {
      name: 'Load it today',
      trigger: 'WAITING_FOR_LOAD',
      conditions: { minAgeHours: 0 },
      assigneeRoleId: roles.OPS,
      dueInHours: 1,
    };
    // An escalation needs someone to go to.
    expect((await admin.post('/task-rules', { ...base, escalateAfterHours: 2 })).status).toBe(400);
    const rule = await admin.post('/task-rules', {
      ...base,
      escalateAfterHours: 2,
      escalateToRoleId: roles.ACCOUNTS,
    });
    expect(rule.status, JSON.stringify(rule.body)).toBe(201);
    expect(rule.body.escalateToRole.id).toBe(roles.ACCOUNTS);

    const b = await bilty();
    const title = `Put ${b.number} on a load`;
    const mine = (c: typeof accounts | typeof ops) =>
      c.get('/office-tasks').then((r) => r.body.find((t: { title: string }) => t.title === title));
    expect(await mine(accounts)).toBeUndefined();
    expect((await mine(ops))?.escalatedAt).toBeNull();

    // Not yet 2 hours past due: stays put. Then the due time slips 3 hours into the past.
    await ops.get('/office-tasks');
    expect(await mine(accounts)).toBeUndefined();
    await prisma.task.updateMany({
      where: { ruleId: rule.body.id },
      data: { dueAt: new Date(Date.now() - 3 * 3_600_000) },
    });
    const moved = await mine(accounts);
    expect(moved).toMatchObject({ priority: 'HIGH', escalatedAt: expect.any(String) });
    expect(moved.assigneeRole.id).toBe(roles.ACCOUNTS);

    // Once only, and editing the rule doesn't pull an escalated task back.
    await accounts.get('/office-tasks');
    await admin.put(`/task-rules/${rule.body.id}`, {
      ...base,
      escalateAfterHours: 2,
      escalateToRoleId: roles.ACCOUNTS,
      priority: 'LOW',
    });
    expect((await mine(accounts))?.priority).toBe('HIGH');
    expect(await prisma.auditLog.count({ where: { action: 'task.escalated' } })).toBe(1);
  });
});

describe('manual tasks', () => {
  it('assigns tasks to a role or person, repeats them, and shows each person their own', async () => {
    const accounts = await as('acc@naad.example', roles.ACCOUNTS as string);
    const due = new Date(Date.now() - 3600_000).toISOString();
    const t = await admin.post('/office-tasks', {
      title: 'Day-end cash tally',
      assigneeRoleId: roles.ACCOUNTS,
      dueAt: due,
      repeat: 'DAILY',
      priority: 'HIGH',
    });
    expect(t.status).toBe(201);
    expect(t.body).toMatchObject({ overdue: true, assigneeRole: { name: 'Accounts' } });

    expect(titles((await accounts.get('/office-tasks')).body)).toContain('Day-end cash tally');
    expect(titles((await ops.get('/office-tasks')).body)).not.toContain('Day-end cash tally');
    expect(titles((await admin.get('/office-tasks?view=all')).body)).toContain(
      'Day-end cash tally',
    );
    // Operations has Tasks: Edit, so it can add tasks too.
    expect((await ops.post('/office-tasks', { title: 'Call HWH agent' })).status).toBe(201);

    // Done: the next day's tally appears.
    expect((await accounts.post(`/office-tasks/${t.body.id}/done`)).body.status).toBe('DONE');
    const next = (await accounts.get('/office-tasks')).body.find(
      (x: { title: string }) => x.title === 'Day-end cash tally',
    );
    expect(new Date(next.dueAt).getTime() - new Date(due).getTime()).toBe(24 * 3600_000);
  });

  it('links a task to a record and refuses links to other companies', async () => {
    const b = await bilty();
    const linked = await ops.post('/office-tasks', {
      title: 'Call consignee',
      linkType: 'BILTY',
      linkId: b.id,
    });
    expect(linked.body.link).toMatchObject({ label: b.number, href: `/admin/bilties/${b.id}` });
    const other = await prisma.tenant.create({ data: { slug: 'other', name: 'Other' } });
    const foreign = await prisma.party.create({ data: { tenantId: other.id, name: 'Foreign' } });
    expect(
      (
        await ops.post('/office-tasks', {
          title: 'Call them',
          linkType: 'PARTY',
          linkId: foreign.id,
        })
      ).status,
    ).toBe(404);
  });
});

describe('dashboard', () => {
  it('shows live figures, only the blocks each person may see', async () => {
    await bilty();
    await bilty();
    const d = (await ops.get('/dashboard')).body;
    expect(d.bookings.today).toMatchObject({ bilties: 2 });
    expect(d.bookings.daily).toHaveLength(30);
    expect(d.bookings.topRoutes[0]).toMatchObject({ route: 'RJT → HWH', bilties: 2 });
    expect(d.money.toPayDuePaise).toBeGreaterThan(0);
    expect(d.tasks.open).toBeGreaterThanOrEqual(0);

    const clerkRole = (
      await admin.post('/roles', { name: 'Clerk', kind: 'STAFF', permissions: { bilties: 'EDIT' } })
    ).body;
    const clerk = await as('clerk@naad.example', clerkRole.id);
    const c = (await clerk.get('/dashboard')).body;
    expect(c.bookings).not.toBeNull();
    expect(c.money).toBeNull();
    expect(c.operations).toBeNull();
    expect(c.tasks).toBeNull();
  });
});
