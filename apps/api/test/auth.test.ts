import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, createUser, resetDatabase, TEST_PASSWORD } from './helpers';

let app: NestExpressApplication;
let prisma: PrismaService;
let tenantId: string;

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  const tenant = await prisma.tenant.create({ data: { slug: 'railivo', name: 'Railivo' } });
  tenantId = tenant.id;
});

function login(email = 'admin@example.com', password = TEST_PASSWORD, tenantSlug = 'railivo') {
  return request(app.getHttpServer()).post('/auth/login').send({ tenantSlug, email, password });
}

describe('GET /health', () => {
  it('reports the database is up', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });
});

describe('POST /auth/login', () => {
  it('logs in with the right password and never returns the password hash', async () => {
    await createUser(prisma, tenantId);
    const res = await login('ADMIN@example.com ');

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ email: 'admin@example.com', roles: ['ADMIN'] });
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');

    const audit = await prisma.auditLog.findMany({ where: { action: 'auth.login' } });
    expect(audit).toHaveLength(1);
  });

  it('rejects a wrong password with a generic message and records the attempt', async () => {
    await createUser(prisma, tenantId);
    const res = await login('admin@example.com', 'wrong-password');

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password');
    expect(await prisma.auditLog.count({ where: { action: 'auth.login_failed' } })).toBe(1);
  });

  it('gives the same answer for an unknown email', async () => {
    const res = await login('nobody@example.com');
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password');
  });

  it('rejects a user from another tenant', async () => {
    const other = await prisma.tenant.create({ data: { slug: 'partner', name: 'Partner' } });
    await createUser(prisma, other.id);
    expect((await login()).status).toBe(401);
  });

  it('rejects a deactivated user', async () => {
    await createUser(prisma, tenantId, { isActive: false });
    expect((await login()).status).toBe(401);
  });

  it('locks an account for 15 minutes after 10 wrong passwords, even with the right one', async () => {
    await createUser(prisma, tenantId);
    for (let i = 0; i < 10; i++) {
      expect((await login('admin@example.com', 'wrong-password')).status).toBe(401);
    }

    const res = await login();
    expect(res.status).toBe(429);
    expect(res.body.message).toBe('Too many failed attempts. Try again in 15 minutes.');
  });

  it('forgets earlier failures after a successful login', async () => {
    await createUser(prisma, tenantId);
    for (let i = 0; i < 9; i++) await login('admin@example.com', 'wrong-password');
    expect((await login()).status).toBe(200);
    for (let i = 0; i < 9; i++) await login('admin@example.com', 'wrong-password');
    expect((await login()).status).toBe(200);
  });

  it('rejects malformed input', async () => {
    const res = await login('not-an-email');
    expect(res.status).toBe(400);
  });
});

describe('GET /auth/me', () => {
  it('returns the logged-in user', async () => {
    await createUser(prisma, tenantId);
    const { body } = await login();
    const res = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${body.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.email).toBe('admin@example.com');
  });

  it('requires a valid token', async () => {
    expect((await request(app.getHttpServer()).get('/auth/me')).status).toBe(401);
    const res = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', 'Bearer not-a-real-token');
    expect(res.status).toBe(401);
  });
});

describe('POST /auth/refresh', () => {
  it('issues new tokens and retires the old refresh token', async () => {
    await createUser(prisma, tenantId);
    const first = (await login()).body;

    const res = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(res.status).toBe(200);
    expect(res.body.refreshToken).not.toBe(first.refreshToken);

    const again = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(again.status).toBe(401);
  });

  it('ends every session when a retired refresh token is reused later (likely stolen)', async () => {
    const user = await createUser(prisma, tenantId);
    const first = (await login()).body;
    const second = (
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: first.refreshToken })
    ).body;

    // Pretend the first token was retired a minute ago, outside the race grace period.
    await prisma.session.updateMany({
      where: { userId: user.id, revokedReason: 'ROTATED' },
      data: { revokedAt: new Date(Date.now() - 60_000) },
    });

    const reuse = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(reuse.status).toBe(401);

    const legit = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: second.refreshToken });
    expect(legit.status).toBe(401);
    expect(await prisma.auditLog.count({ where: { action: 'auth.refresh_reuse_detected' } })).toBe(
      1,
    );
  });
});

describe('POST /auth/logout', () => {
  it('ends the session so its refresh token stops working', async () => {
    await createUser(prisma, tenantId);
    const { refreshToken } = (await login()).body;

    const res = await request(app.getHttpServer()).post('/auth/logout').send({ refreshToken });
    expect(res.status).toBe(204);

    const after = await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken });
    expect(after.status).toBe(401);
  });
});

describe('GET /admin/overview', () => {
  it('is available to admin panel roles', async () => {
    await createUser(prisma, tenantId, { roles: ['OPS'] });
    const { accessToken } = (await login()).body;
    const res = await request(app.getHttpServer())
      .get('/admin/overview')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ tenant: { slug: 'railivo' }, activeUsers: 1 });
  });

  it('is forbidden to customers', async () => {
    await createUser(prisma, tenantId, { roles: ['CUSTOMER'] });
    const { accessToken } = (await login()).body;
    const res = await request(app.getHttpServer())
      .get('/admin/overview')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(403);
  });
});
