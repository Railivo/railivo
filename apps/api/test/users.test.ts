import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase, roleIds } from './helpers';

const NAAD_GSTIN = '24HNBPK4914G2Z4';

let app: NestExpressApplication;
let prisma: PrismaService;
let superAdmin: Awaited<ReturnType<typeof loginAs>>;
let admin: Awaited<ReturnType<typeof loginAs>>;
let ops: Awaited<ReturnType<typeof loginAs>>;
let tenant: { id: string; slug: string };
let roles: Record<string, string>;

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  tenant = await prisma.tenant.create({ data: { slug: 'naad', name: 'Naad Logistics' } });
  superAdmin = await loginAs(app, prisma, tenant, ['SUPER_ADMIN']);
  admin = await loginAs(app, prisma, tenant, ['ADMIN']);
  ops = await loginAs(app, prisma, tenant, ['OPS']);
  roles = await roleIds(admin);
});

function login(email: string, password: string) {
  return request(app.getHttpServer())
    .post('/auth/login')
    .send({ tenantSlug: 'naad', email, password });
}

async function createAgent(name: string, stationCodes: string[]) {
  const stationIds: string[] = [];
  for (const code of stationCodes) {
    const existing = await prisma.station.findFirst({ where: { tenantId: tenant.id, code } });
    stationIds.push(
      existing?.id ?? (await admin.post('/stations', { code, name: code, cityName: code })).body.id,
    );
  }
  return (await admin.post('/agents', { name, phone: '9999999999', stationIds })).body as {
    id: string;
  };
}

describe('managing users', () => {
  it('lets admins add staff, who must change their password at first login', async () => {
    const res = await admin.post('/users', {
      name: 'Ravi Ops',
      email: 'ravi@naad.example',
      accessRoleId: roles.OPS,
      password: 'temporary-123',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      accessRole: { name: 'Operations' },
      superAdmin: false,
      mustChangePassword: true,
      isActive: true,
    });
    expect(res.body.permissions).toMatchObject({ bilties: 'EDIT', rates: 'VIEW', users: 'NONE' });
    expect(JSON.stringify(res.body)).not.toContain('password-123');

    const first = await login('ravi@naad.example', 'temporary-123');
    expect(first.body.user.mustChangePassword).toBe(true);

    const changed = await request(app.getHttpServer())
      .post('/auth/change-password')
      .set('Authorization', `Bearer ${first.body.accessToken}`)
      .send({ currentPassword: 'temporary-123', newPassword: 'my-own-password-9' });
    expect(changed.status).toBe(200);
    expect(changed.body.user.mustChangePassword).toBe(false);

    // The old session ended; the new password works, the old one doesn't.
    const reuse = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: first.body.refreshToken });
    expect(reuse.status).toBe(401);
    expect((await login('ravi@naad.example', 'temporary-123')).status).toBe(401);
    expect((await login('ravi@naad.example', 'my-own-password-9')).status).toBe(200);
  });

  it('refuses a wrong current password when changing it', async () => {
    await admin.post('/users', {
      name: 'X',
      email: 'x@naad.example',
      accessRoleId: roles.OPS,
      password: 'temporary-123',
    });
    const first = await login('x@naad.example', 'temporary-123');
    const res = await request(app.getHttpServer())
      .post('/auth/change-password')
      .set('Authorization', `Bearer ${first.body.accessToken}`)
      .send({ currentPassword: 'wrong-password', newPassword: 'my-own-password-9' });
    expect(res.status).toBe(400);
  });

  it('keeps user management to admins, and super admin accounts to super admins', async () => {
    const body = { name: 'Boss', email: 'boss@naad.example', password: 'temporary-123' };
    expect((await ops.get('/users')).status).toBe(403);
    expect((await admin.post('/users', { ...body, superAdmin: true })).status).toBe(403);
    expect((await superAdmin.post('/users', { ...body, superAdmin: true })).status).toBe(201);
  });

  it('refuses duplicate emails', async () => {
    const body = {
      name: 'A',
      email: 'dup@naad.example',
      accessRoleId: roles.OPS,
      password: 'temporary-123',
    };
    await admin.post('/users', body);
    const res = await admin.post('/users', body);
    expect(res.status).toBe(409);
  });

  it('logs a user out everywhere when they are deactivated or their roles change', async () => {
    const created = (
      await admin.post('/users', {
        name: 'Temp',
        email: 'temp@naad.example',
        accessRoleId: roles.OPS,
        password: 'temporary-123',
      })
    ).body;
    const session = (await login('temp@naad.example', 'temporary-123')).body;

    const res = await admin.put(`/users/${created.id}`, {
      name: 'Temp',
      email: 'temp@naad.example',
      accessRoleId: roles.OPS,
      isActive: false,
    });
    expect(res.status).toBe(200);
    const refresh = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: session.refreshToken });
    expect(refresh.status).toBe(401);
    expect((await login('temp@naad.example', 'temporary-123')).status).toBe(401);
  });

  it('stops admins locking themselves out and keeps at least one super admin', async () => {
    const users = (await superAdmin.get('/users')).body as {
      id: string;
      email: string;
      superAdmin: boolean;
      accessRole: { name: string } | null;
    }[];
    const me = users.find((u) => u.superAdmin) as { id: string; email: string };
    const deactivateSelf = await superAdmin.put(`/users/${me.id}`, {
      name: 'Me',
      email: me.email,
      superAdmin: true,
      isActive: false,
    });
    expect(deactivateSelf.status).toBe(400);

    const adminMe = users.find((u) => u.accessRole?.name === 'Admin') as {
      id: string;
      email: string;
    };
    const dropOwnAdmin = await admin.put(`/users/${adminMe.id}`, {
      name: 'Me',
      email: adminMe.email,
      accessRoleId: roles.OPS,
      isActive: true,
    });
    expect(dropOwnAdmin.status).toBe(400);

    // Another super admin can't remove the only super admin's role either.
    const second = (
      await superAdmin.post('/users', {
        name: 'Second',
        email: 'second@naad.example',
        superAdmin: true,
        password: 'temporary-123',
      })
    ).body;
    await superAdmin.put(`/users/${second.id}`, {
      name: 'Second',
      email: 'second@naad.example',
      accessRoleId: roles.ADMIN,
      isActive: true,
    });
    const removeLast = await admin.put(`/users/${me.id}`, {
      name: 'Me',
      email: me.email,
      accessRoleId: roles.ADMIN,
      isActive: true,
    });
    expect(removeLast.status).toBe(403);
  });

  it('resets a password: user is logged out and must change it again', async () => {
    const created = (
      await admin.post('/users', {
        name: 'R',
        email: 'r@naad.example',
        accessRoleId: roles.OPS,
        password: 'temporary-123',
      })
    ).body;
    const res = await admin.post(`/users/${created.id}/reset-password`, {
      password: 'another-temp-4',
    });
    expect(res.status).toBe(200);
    expect(res.body.mustChangePassword).toBe(true);
    expect((await login('r@naad.example', 'another-temp-4')).status).toBe(200);
    expect(await prisma.auditLog.count({ where: { action: 'user.password_reset' } })).toBe(1);
  });

  it('requires agent logins to be linked to an agent of the same company', async () => {
    const noAgent = await admin.post('/users', {
      name: 'Agent',
      email: 'agent@naad.example',
      accessRoleId: roles.AGENT,
      password: 'temporary-123',
    });
    expect(noAgent.status).toBe(400);

    const other = await prisma.tenant.create({ data: { slug: 'other', name: 'Other' } });
    const foreignAgent = await prisma.agent.create({
      data: { tenantId: other.id, name: 'Foreign', phone: '9000000000' },
    });
    const res = await admin.post('/users', {
      name: 'Agent',
      email: 'agent@naad.example',
      accessRoleId: roles.AGENT,
      agentId: foreignAgent.id,
      password: 'temporary-123',
    });
    expect(res.status).toBe(404);
  });
});

describe('agent area', () => {
  it('shows an agent only bilties from or to their own stations', async () => {
    const rajkotAgent = await createAgent('Rajkot Agent', ['RJT']);
    const howrahAgent = await createAgent('Howrah Agent', ['HWH']);
    await createAgent('Delhi Agent', ['DEE']);
    const stations = await prisma.station.findMany({ where: { tenantId: tenant.id } });
    const id = (code: string) => stations.find((s) => s.code === code)?.id as string;
    await admin.post('/rates', {
      originStationId: id('RJT'),
      destinationStationId: id('HWH'),
      ratePerKgPaise: 2500,
    });
    await admin.post('/rates', {
      originStationId: id('RJT'),
      destinationStationId: id('DEE'),
      ratePerKgPaise: 1700,
    });
    const branchId = (
      await admin.post('/branches', {
        code: 'RJT',
        name: 'Rajkot',
        city: 'Rajkot',
        stateCode: '24',
        gstin: NAAD_GSTIN,
      })
    ).body.id;
    const bilty = (to: string) => ({
      branchId,
      mode: 'RAIL',
      biltyDate: '2026-10-19',
      originStationId: id('RJT'),
      destinationStationId: id(to),
      consignor: { name: 'Sender' },
      consignee: { name: `Receiver ${to}`, mobile: '9830000000' },
      packages: 1,
      actualWeightGrams: 5000,
      chargeableWeightGrams: 5000,
      rateBasis: 'PER_KG',
      paymentType: 'TO_PAY',
      deliveryType: 'STATION',
      riskType: 'OWNER',
    });
    await ops.post('/bilties', bilty('HWH'));
    await ops.post('/bilties', bilty('DEE'));

    await admin.post('/users', {
      name: 'Howrah Agent Login',
      email: 'hwh@naad.example',
      accessRoleId: roles.AGENT,
      agentId: howrahAgent.id,
      password: 'temporary-123',
    });
    await admin.post('/users', {
      name: 'Rajkot Agent Login',
      email: 'rjt@naad.example',
      accessRoleId: roles.AGENT,
      agentId: rajkotAgent.id,
      password: 'temporary-123',
    });

    const asAgent = async (email: string) => {
      const token = (await login(email, 'temporary-123')).body.accessToken;
      return request(app.getHttpServer())
        .get('/agent/bilties')
        .set('Authorization', `Bearer ${token}`);
    };

    const howrah = (await asAgent('hwh@naad.example')).body;
    expect(howrah.stations.map((s: { code: string }) => s.code)).toEqual(['HWH']);
    expect(
      howrah.bilties.map(
        (b: { destinationCode: string; isIncoming: boolean; isOutgoing: boolean }) => [
          b.destinationCode,
          b.isIncoming,
          b.isOutgoing,
        ],
      ),
    ).toEqual([['HWH', true, false]]);

    const rajkot = (await asAgent('rjt@naad.example')).body;
    expect(rajkot.bilties).toHaveLength(2);
    expect(
      rajkot.bilties.every(
        (b: { isIncoming: boolean; isOutgoing: boolean }) => b.isOutgoing && !b.isIncoming,
      ),
    ).toBe(true);

    // An agent working both ends sees the bilty as both sending and arriving.
    const both = await createAgent('Both Ends', ['RJT', 'HWH']);
    await admin.post('/users', {
      name: 'Both',
      email: 'both@naad.example',
      accessRoleId: roles.AGENT,
      agentId: both.id,
      password: 'temporary-123',
    });
    const bothView = (await asAgent('both@naad.example')).body;
    const toHowrah = bothView.bilties.find(
      (b: { destinationCode: string }) => b.destinationCode === 'HWH',
    );
    expect(toHowrah).toMatchObject({ isOutgoing: true, isIncoming: true });

    // Agents can't use the admin side, and staff without an agent link can't use the agent area.
    const agentToken = (await login('hwh@naad.example', 'temporary-123')).body.accessToken;
    const adminRoute = await request(app.getHttpServer())
      .get('/bilties')
      .set('Authorization', `Bearer ${agentToken}`);
    expect(adminRoute.status).toBe(403);
    expect((await ops.get('/agent/bilties')).status).toBe(403);
  });
});
