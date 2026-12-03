import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase, roleIds } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let owner: Client;
let naadAdmin: Client;
let partnerOwner: Client;
let partnerId: string;
let naadId: string;

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  const naad = await prisma.tenant.create({
    data: { slug: 'naad', name: 'Naad Logistics', isPlatform: true },
  });
  const partner = await prisma.tenant.create({ data: { slug: 'partner', name: 'Partner Cargo' } });
  naadId = naad.id;
  partnerId = partner.id;
  owner = await loginAs(app, prisma, naad, ['SUPER_ADMIN']);
  naadAdmin = await loginAs(app, prisma, naad, ['ADMIN']);
  partnerOwner = await loginAs(app, prisma, partner, ['SUPER_ADMIN']);
});

const branch = (client: Client, code: string) =>
  client.post('/branches', { code, name: code, city: code, stateCode: '24' });

describe('platform: plans and companies', () => {
  it('lets only the platform’s super admins manage plans and companies', async () => {
    expect((await owner.get('/auth/me')).body.platform).toBe(true);
    expect((await partnerOwner.get('/auth/me')).body.platform).toBe(false);
    expect((await naadAdmin.get('/auth/me')).body.platform).toBe(false);

    const plans = (await owner.get('/platform/plans')).body;
    expect(plans.map((p: { code: string }) => p.code)).toEqual([
      'STARTER',
      'BUSINESS',
      'ENTERPRISE',
    ]);
    // A super admin of another company, or an admin of the platform company: no.
    expect((await partnerOwner.get('/platform/plans')).status).toBe(403);
    expect((await naadAdmin.get('/platform/tenants')).status).toBe(403);

    const tenants = (await owner.get('/platform/tenants')).body;
    expect(tenants).toEqual([
      expect.objectContaining({
        name: 'Naad Logistics',
        isPlatform: true,
        status: 'ACTIVE',
        plan: null,
      }),
      expect.objectContaining({ name: 'Partner Cargo', isPlatform: false, users: 1 }),
    ]);
    // The platform company can't be suspended.
    expect(
      (
        await owner.put(`/platform/tenants/${naadId}/plan`, {
          planCode: 'STARTER',
          status: 'SUSPENDED',
          trialEndsAt: '',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await owner.put(`/platform/tenants/${partnerId}/plan`, {
          planCode: 'STARTER',
          status: 'TRIAL',
          trialEndsAt: '',
        })
      ).body.message,
    ).toMatch(/trial needs/);
    const moved = await owner.put(`/platform/tenants/${partnerId}/plan`, {
      planCode: 'STARTER',
      status: 'TRIAL',
      trialEndsAt: '2026-12-31',
    });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    expect(moved.body).toMatchObject({
      plan: { code: 'STARTER' },
      status: 'TRIAL',
      trialEndsAt: '2026-12-31',
    });
    expect(await prisma.auditLog.count({ where: { action: 'tenant.plan_changed' } })).toBe(1);
  });

  it('holds a company to its plan’s limits, and shows it its plan and use', async () => {
    await owner.get('/platform/plans');
    // A tiny plan: one branch, two logins.
    const tiny = {
      code: 'TINY',
      name: 'Tiny',
      monthlyFeePaise: 100_000,
      includedBilties: 10,
      extraBiltyPaise: 500,
      maxBranches: 1,
      maxUsers: 2,
      features: [],
    };
    const saved = await owner.put('/platform/plans', tiny);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect((await partnerOwner.put('/platform/plans', { ...tiny, name: 'Mine' })).status).toBe(403);
    await owner.put(`/platform/tenants/${partnerId}/plan`, {
      planCode: 'TINY',
      status: 'ACTIVE',
      trialEndsAt: '',
    });

    expect((await branch(partnerOwner, 'AAA')).status).toBe(201);
    const second = await branch(partnerOwner, 'BBB');
    expect(second.status).toBe(400);
    expect(second.body.message).toMatch(/Tiny plan allows 1 branches/);
    // The platform company has no plan, so no limits.
    expect((await branch(owner, 'RJT')).status).toBe(201);
    expect((await branch(owner, 'ADI')).status).toBe(201);

    const roles = await roleIds(partnerOwner);
    const addUser = (email: string) =>
      partnerOwner.post('/users', {
        name: email,
        email,
        accessRoleId: roles.OPS,
        password: 'temporary-123',
      });
    expect((await addUser('one@partner.example')).status).toBe(201);
    expect((await addUser('two@partner.example')).body.message).toMatch(/allows 2 logins/);

    const billing = (await partnerOwner.get('/billing')).body;
    expect(billing).toMatchObject({
      status: 'ACTIVE',
      plan: { code: 'TINY', maxBranches: 1 },
      usage: { bilties: 0, users: 2, branches: 1 },
      estimate: { feePaise: 100_000, extraBilties: 0, totalPaise: 100_000 },
    });
  });
});
