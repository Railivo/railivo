import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase, roleIds } from './helpers';

let app: NestExpressApplication;
let prisma: PrismaService;
let superAdmin: Awaited<ReturnType<typeof loginAs>>;
let admin: Awaited<ReturnType<typeof loginAs>>;
let roles: Record<string, string>;

const PASSWORD = 'temporary-123';
const NONE = {
  bilties: 'NONE',
  loads: 'NONE',
  deliveries: 'NONE',
  parties: 'NONE',
  rates: 'NONE',
  masters: 'NONE',
  settings: 'NONE',
  users: 'NONE',
  reports: 'NONE',
  tasks: 'NONE',
  audit: 'NONE',
};

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  const tenant = await prisma.tenant.create({ data: { slug: 'naad', name: 'Naad Logistics' } });
  superAdmin = await loginAs(app, prisma, tenant, ['SUPER_ADMIN']);
  admin = await loginAs(app, prisma, tenant, ['ADMIN']);
  roles = await roleIds(admin);
});

async function as(email: string) {
  const res = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ tenantSlug: 'naad', email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`Login failed for ${email}: ${res.status}`);
  const token = res.body.accessToken as string;
  const server = app.getHttpServer();
  return {
    token,
    me: res.body.user,
    refreshToken: res.body.refreshToken as string,
    get: (path: string) => request(server).get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, body?: object) =>
      request(server)
        .post(path)
        .set('Authorization', `Bearer ${token}`)
        .send(body ?? {}),
    put: (path: string, body?: object) =>
      request(server)
        .put(path)
        .set('Authorization', `Bearer ${token}`)
        .send(body ?? {}),
    delete: (path: string) => request(server).delete(path).set('Authorization', `Bearer ${token}`),
  };
}

async function addUser(email: string, fields: Record<string, unknown>, by = admin) {
  const res = await by.post('/users', {
    name: email.split('@')[0],
    email,
    password: PASSWORD,
    ...fields,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { id: string };
}

async function addRole(name: string, permissions: Record<string, string>, by = admin) {
  const res = await by.post('/roles', {
    name,
    kind: 'STAFF',
    permissions: { ...NONE, ...permissions },
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { id: string };
}

describe('roles', () => {
  it('gives every company the standard roles, and links older accounts to them at login', async () => {
    const list = (await admin.get('/roles')).body as {
      builtInKey: string;
      name: string;
      userCount: number;
    }[];
    expect(list.map((r) => r.builtInKey)).toEqual([
      'ADMIN',
      'OPS',
      'ACCOUNTS',
      'AGENT',
      'WAREHOUSE_STAFF',
    ]);
    // The admin test account was created without a role and linked at login.
    expect(list.find((r) => r.builtInKey === 'ADMIN')?.userCount).toBe(1);

    const me = (await admin.get('/auth/me')).body;
    expect(me).toMatchObject({ roleName: 'Admin', branchIds: [] });
    expect(me.permissions.users).toBe('FULL');
    expect((await superAdmin.get('/auth/me')).body).toMatchObject({
      roleName: null,
      permissions: { audit: 'FULL' },
    });
  });

  it('lets a custom role do exactly what it allows', async () => {
    const clerk = await addRole('Booking clerk', { bilties: 'EDIT' });
    await addUser('clerk@naad.example', { accessRoleId: clerk.id });
    const c = await as('clerk@naad.example');

    expect((await c.get('/bilties')).status).toBe(200);
    // Bilty forms need stations, parties and rates, so bilty editors can read them.
    expect((await c.get('/stations')).status).toBe(200);
    expect((await c.get('/rates')).status).toBe(200);
    expect((await c.get('/loads')).status).toBe(403);
    expect((await c.get('/users')).status).toBe(403);
    expect((await c.post('/rates', {})).status).toBe(403);
    expect((await c.post('/stations', { code: 'X', name: 'X', cityName: 'X' })).status).toBe(403);
    expect(
      (await c.post('/bilties/00000000-0000-7000-8000-000000000000/cancel', { reason: 'x' }))
        .status,
    ).toBe(403);
  });

  it('applies per-user overrides on top of the role', async () => {
    const clerk = await addRole('Booking clerk', { bilties: 'EDIT' });
    const user = await addUser('clerk@naad.example', {
      accessRoleId: clerk.id,
      permissionOverrides: { masters: 'EDIT' },
    });
    expect((await admin.get(`/users/${user.id}`)).body.permissions).toMatchObject({
      bilties: 'EDIT',
      masters: 'EDIT',
    });
    const c = await as('clerk@naad.example');
    expect(
      (await c.post('/stations', { code: 'RJT', name: 'Rajkot', cityName: 'Rajkot' })).status,
    ).toBe(201);
  });

  it('never lets someone give more access than they have', async () => {
    const hr = await addRole('HR', { users: 'EDIT', bilties: 'VIEW' });
    await addUser('hr@naad.example', { accessRoleId: hr.id });
    const h = await as('hr@naad.example');

    // Users:EDIT can add people with a role no stronger than their own…
    const viewer = await addRole('Viewer', { bilties: 'VIEW' });
    await addUser('v@naad.example', { accessRoleId: viewer.id }, h);
    // …but not an admin, not per-user overrides (needs users:FULL), and not roles.
    expect(
      (
        await h.post('/users', {
          name: 'A',
          email: 'a@naad.example',
          password: PASSWORD,
          accessRoleId: roles.ADMIN,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await h.post('/users', {
          name: 'B',
          email: 'b@naad.example',
          password: PASSWORD,
          accessRoleId: viewer.id,
          permissionOverrides: { bilties: 'NONE' },
        })
      ).status,
    ).toBe(403);
    expect((await h.post('/roles', { name: 'X', kind: 'STAFF', permissions: NONE })).status).toBe(
      403,
    );

    // An admin can't change their own role's permissions; a super admin can.
    const adminRole = { name: 'Admin', kind: 'STAFF', permissions: { ...NONE, users: 'FULL' } };
    expect((await admin.put(`/roles/${roles.ADMIN}`, adminRole)).status).toBe(403);
    // Operations can't even see roles.
    await addUser('ops@naad.example', { accessRoleId: roles.OPS });
    expect((await (await as('ops@naad.example')).get('/roles')).status).toBe(403);
  });

  it('logs everyone with a role out when the role changes, so new permissions apply at once', async () => {
    const clerk = await addRole('Booking clerk', { bilties: 'EDIT' });
    await addUser('clerk@naad.example', { accessRoleId: clerk.id });
    const before = await as('clerk@naad.example');
    expect((await before.get('/loads')).status).toBe(403);

    const res = await admin.put(`/roles/${clerk.id}`, {
      name: 'Booking clerk',
      kind: 'STAFF',
      permissions: { ...NONE, bilties: 'EDIT', loads: 'VIEW' },
    });
    expect(res.status).toBe(200);
    const refresh = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: before.refreshToken });
    expect(refresh.status).toBe(401);
    expect((await (await as('clerk@naad.example')).get('/loads')).status).toBe(200);
    expect(await prisma.auditLog.count({ where: { action: 'role.updated' } })).toBe(1);
  });

  it('keeps standard roles and roles in use', async () => {
    expect((await admin.delete(`/roles/${roles.OPS}`)).status).toBe(400);
    const clerk = await addRole('Booking clerk', { bilties: 'EDIT' });
    const user = await addUser('clerk@naad.example', { accessRoleId: clerk.id });
    expect((await admin.delete(`/roles/${clerk.id}`)).status).toBe(400);
    await admin.put(`/users/${user.id}`, {
      name: 'clerk',
      email: 'clerk@naad.example',
      accessRoleId: roles.OPS,
      isActive: true,
    });
    expect((await admin.delete(`/roles/${clerk.id}`)).status).toBe(204);
    expect(
      (await admin.post('/roles', { name: 'Operations', kind: 'STAFF', permissions: NONE })).status,
    ).toBe(409);
  });

  it('links agent roles to an agent and keeps them out of the admin panel', async () => {
    const agent = (await admin.post('/agents', { name: 'HWH Agent', phone: '9999999999' })).body;
    expect(
      (
        await admin.post('/users', {
          name: 'A',
          email: 'a@naad.example',
          password: PASSWORD,
          accessRoleId: roles.AGENT,
        })
      ).status,
    ).toBe(400);
    await addUser('a@naad.example', { accessRoleId: roles.AGENT, agentId: agent.id });
    const a = await as('a@naad.example');
    expect(a.me).toMatchObject({ roles: ['AGENT'], agentId: agent.id, roleName: 'Agent' });
    expect((await a.get('/bilties')).status).toBe(403);
    expect((await a.get('/agent/loads')).status).toBe(200);
  });
});

describe('branch limits', () => {
  it('shows and lets a user work only in their branches', async () => {
    const branch = async (code: string, stateCode: string) =>
      (await admin.post('/branches', { code, name: code, city: code, stateCode })).body
        .id as string;
    const rjt = await branch('RJT', '24');
    const adi = await branch('ADI', '24');
    const st: Record<string, string> = {};
    for (const code of ['RJT', 'HWH']) {
      st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
    }
    await admin.post('/rates', {
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      ratePerKgPaise: 2000,
    });
    const bilty = (branchId: string) => ({
      branchId,
      mode: 'RAIL',
      biltyDate: '2026-10-19',
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      consignor: { name: 'Sender' },
      consignee: { name: 'Receiver' },
      packages: 1,
      actualWeightGrams: 5000,
      chargeableWeightGrams: 5000,
      rateBasis: 'PER_KG',
      paymentType: 'PAID',
      deliveryType: 'STATION',
      riskType: 'OWNER',
    });
    const inAdi = (await admin.post('/bilties', bilty(adi))).body;
    expect(inAdi.number).toMatch(/ADI/);

    await addUser('rjt@naad.example', { accessRoleId: roles.OPS, branchIds: [rjt] });
    const u = await as('rjt@naad.example');
    expect(u.me.branchIds).toEqual([rjt]);
    expect((await u.get('/branches')).body.map((b: { code: string }) => b.code)).toEqual(['RJT']);
    expect((await u.post('/bilties', bilty(adi))).status).toBe(403);
    const mine = await u.post('/bilties', bilty(rjt));
    expect(mine.status).toBe(201);
    expect((await u.get('/bilties')).body.map((b: { id: string }) => b.id)).toEqual([mine.body.id]);
    expect((await u.get(`/bilties/${inAdi.id}`)).status).toBe(404);
    expect((await u.post('/loads', { branchId: adi, originStationId: st.RJT })).status).toBe(403);

    // Someone limited to a branch can't give out other branches.
    const hr = await addRole('HR', {
      users: 'EDIT',
      bilties: 'EDIT',
      loads: 'FULL',
      loadingPayments: 'VIEW',
      deliveries: 'EDIT',
      parties: 'EDIT',
      rates: 'VIEW',
      masters: 'FULL',
      settings: 'VIEW',
      reports: 'VIEW',
      tasks: 'EDIT',
    });
    await addUser('hr@naad.example', { accessRoleId: hr.id, branchIds: [rjt] });
    const h = await as('hr@naad.example');
    const give = (branchIds: string[]) =>
      h.post('/users', {
        name: 'N',
        email: `n${branchIds.length}@naad.example`,
        password: PASSWORD,
        accessRoleId: roles.OPS,
        branchIds,
      });
    expect((await give([adi])).status).toBe(403);
    expect((await give([])).status).toBe(403);
    expect((await give([rjt])).status).toBe(201);
  });
});

describe('new permission areas', () => {
  it('gives standard roles saved before an area existed that role’s default for it', async () => {
    const role = await prisma.accessRole.findUniqueOrThrow({ where: { id: roles.ADMIN } });
    const { agentPartPayments: _dropped, ...older } = role.permissions as Record<string, string>;
    await prisma.accessRole.update({ where: { id: roles.ADMIN }, data: { permissions: older } });
    const ops = await prisma.accessRole.findUniqueOrThrow({ where: { id: roles.OPS } });
    await prisma.accessRole.update({
      where: { id: roles.OPS },
      data: { permissions: { ...(ops.permissions as Record<string, string>), bilties: 'VIEW' } },
    });

    const list = (await admin.get('/roles')).body as {
      builtInKey: string;
      permissions: Record<string, string>;
    }[];
    expect(list.find((r) => r.builtInKey === 'ADMIN')?.permissions.agentPartPayments).toBe('FULL');
    // Areas a company has already set are left alone.
    expect(list.find((r) => r.builtInKey === 'OPS')?.permissions.bilties).toBe('VIEW');
  });
});
