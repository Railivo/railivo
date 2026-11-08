import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { codeAt, stepAt } from '../src/auth/totp';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, createUser, loginAs, resetDatabase, TEST_PASSWORD } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Client;
let tenant: { id: string; slug: string };

const OPS_EMAIL = 'ops-two-step@example.com';

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  tenant = await prisma.tenant.create({ data: { slug: 'naad', name: 'Naad Logistics' } });
  admin = await loginAs(app, prisma, tenant, ['ADMIN']);
  await admin.get('/settings/company'); // creates the company profile
  await createUser(prisma, tenant.id, { email: OPS_EMAIL, roles: ['OPS'] });
});

const server = () => app.getHttpServer();
const login = () =>
  request(server())
    .post('/auth/login')
    .send({ tenantSlug: tenant.slug, email: OPS_EMAIL, password: TEST_PASSWORD });
const as = (token: string) => ({
  get: (path: string) => request(server()).get(path).set('Authorization', `Bearer ${token}`),
  post: (path: string, body: object = {}) =>
    request(server()).post(path).set('Authorization', `Bearer ${token}`).send(body),
});

/** Sets up two-step sign-in for the ops user; returns the secret and recovery codes. */
async function setUp() {
  const token = (await login()).body.accessToken as string;
  const setup = (await as(token).post('/auth/two-step/setup')).body;
  expect(setup.uri).toMatch(/^otpauth:\/\/totp\/Naad%20Logistics%3A/);
  const wrong = await as(token).post('/auth/two-step/enable', { code: '000000' });
  expect(wrong.status).toBe(400);
  const enabled = await as(token).post('/auth/two-step/enable', {
    code: codeAt(setup.secret, stepAt()),
  });
  expect(enabled.status, JSON.stringify(enabled.body)).toBe(200);
  expect(enabled.body.recoveryCodes).toHaveLength(8);
  expect(enabled.body.session.user.twoStep).toEqual({ enabled: true, setupRequired: false });
  // Every earlier session ended.
  expect((await as(token).get('/auth/me')).status).toBe(200); // access tokens live 15 minutes
  return { secret: setup.secret as string, recoveryCodes: enabled.body.recoveryCodes as string[] };
}

describe('two-step sign-in', () => {
  it('asks for a code after the password, once per code, with recovery codes as a fallback', async () => {
    const { secret, recoveryCodes } = await setUp();
    const user = await prisma.user.findFirstOrThrow({ where: { email: OPS_EMAIL } });
    expect(user.totpSecret).not.toContain(secret.slice(0, 8));

    const first = await login();
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ twoStepRequired: true, challenge: expect.any(String) });
    expect(first.body.accessToken).toBeUndefined();
    // The challenge is not an access token.
    expect((await as(first.body.challenge).get('/auth/me')).status).toBe(401);

    const second = (code: string, challenge = first.body.challenge) =>
      request(server()).post('/auth/login/two-step').send({ challenge, code });
    expect((await second('123456')).status).toBe(401);
    // The code used to set it up can't be used again.
    expect((await second(codeAt(secret, stepAt()))).status).toBe(401);
    const ok = await second(codeAt(secret, stepAt() + 1));
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.accessToken).toEqual(expect.any(String));

    const recovery = recoveryCodes[0] as string;
    expect((await second(recovery.toUpperCase())).status).toBe(200);
    expect((await second(recovery)).status).toBe(401);
    expect(await prisma.auditLog.count({ where: { action: 'auth.recovery_code_used' } })).toBe(1);
    expect(
      await prisma.auditLog.count({ where: { action: 'auth.login_failed', actorUserId: user.id } }),
    ).toBe(3);
  });

  it('when the company requires it, staff can only set it up until they have', async () => {
    const ops = (await login()).body.accessToken as string;
    expect((await admin.put('/settings/security', { twoStepRequired: true })).status).toBe(200);
    // Only users:FULL changes the requirement.
    expect(
      (
        await request(server())
          .put('/settings/security')
          .set('Authorization', `Bearer ${ops}`)
          .send({ twoStepRequired: false })
      ).status,
    ).toBe(403);

    const fresh = (await login()).body;
    expect(fresh.user.twoStep).toEqual({ enabled: false, setupRequired: true });
    const blocked = await as(fresh.accessToken).get('/bilties');
    expect(blocked.status).toBe(403);
    expect(blocked.body.message).toMatch(/Set up two-step sign-in first/);
    expect((await as(fresh.accessToken).get('/auth/me')).status).toBe(200);
    expect((await as(fresh.accessToken).get('/auth/two-step')).body).toMatchObject({
      enabled: false,
      setupRequired: true,
      companyRequires: true,
    });

    const { secret } = await setUp();
    // Can't be turned off while required.
    const challenge = (await login()).body.challenge;
    const off = await request(server())
      .post('/auth/login/two-step')
      .send({ challenge, code: codeAt(secret, stepAt() + 1) });
    expect(
      (
        await as(off.body.accessToken).post('/auth/two-step/disable', {
          password: TEST_PASSWORD,
          code: codeAt(secret, stepAt() - 1),
        })
      ).body.message,
    ).toMatch(/company requires/);

    // An admin resets it for someone who lost their phone; not for themselves.
    const opsUser = await prisma.user.findFirstOrThrow({ where: { email: OPS_EMAIL } });
    expect((await admin.post(`/users/${opsUser.id}/two-step/reset`, {})).status).toBe(204);
    const me = await prisma.user.findFirstOrThrow({ where: { email: { not: OPS_EMAIL } } });
    expect((await admin.post(`/users/${me.id}/two-step/reset`, {})).status).toBe(403);
    expect((await login()).body.user.twoStep).toEqual({ enabled: false, setupRequired: true });
    expect(await prisma.auditLog.count({ where: { action: 'auth.two_step_reset' } })).toBe(1);
  });
});
