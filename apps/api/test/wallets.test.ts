import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase, roleIds } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Client;
let ops: Client;
let other: Client;
let agentId: string;
let partyId: string;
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
  const station = (await admin.post('/stations', { code: 'HWH', name: 'HWH', cityName: 'Kolkata' }))
    .body.id;
  agentId = (
    await admin.post('/agents', { name: 'HWH Agent', phone: '9999999999', stationIds: [station] })
  ).body.id;
  partyId = (await admin.post('/parties', { name: 'Shah Traders', mobile: '9876543210' })).body.id;
});

/** What a ledger shows as held for its owner: credits less debits. */
async function held(where: { agentId?: string; partyId?: string; systemKey?: string }) {
  const ledger = await prisma.ledger.findFirstOrThrow({ where });
  const lines = await prisma.voucherLine.findMany({ where: { ledgerId: ledger.id } });
  return lines.reduce((s, l) => s + Number(l.creditPaise) - Number(l.debitPaise), 0);
}

const add = (client: Client, body: Record<string, unknown>) =>
  client.post('/wallets/entries', {
    holder: 'AGENT',
    holderId: agentId,
    amountPaise: 500_000,
    entryDate: today,
    mode: 'UPI',
    reference: 'UTR1',
    ...body,
  });

describe('wallets', () => {
  it('takes money in and gives it back, posted to the books, never below zero', async () => {
    expect((await admin.get(`/wallets/AGENT/${agentId}`)).body).toMatchObject({
      name: 'HWH Agent',
      balancePaise: 0,
      entries: [],
    });
    // Operations can't touch money; another company can't see this agent.
    expect((await add(ops, {})).status).toBe(403);
    expect((await add(other, {})).status).toBe(404);

    const topped = await add(admin, {});
    expect(topped.status, JSON.stringify(topped.body)).toBe(201);
    expect(topped.body).toMatchObject({ balancePaise: 500_000, availablePaise: 500_000 });
    expect(topped.body.entries[0]).toMatchObject({ kind: 'TOPUP', amountPaise: 500_000 });
    expect(await held({ agentId })).toBe(500_000);
    expect(-(await held({ systemKey: 'BANK' }))).toBe(500_000);

    // Giving back more than is there is refused, even with credit allowed.
    await admin.put('/wallets/credit', {
      holder: 'AGENT',
      holderId: agentId,
      creditLimitPaise: 100_000,
    });
    expect(
      (await add(admin, { kind: 'REFUND', amountPaise: 500_001, mode: 'CASH' })).body.message,
    ).toMatch(/not that much/);
    const back = await add(admin, { kind: 'REFUND', amountPaise: 200_000, mode: 'CASH' });
    expect(back.body).toMatchObject({ balancePaise: 300_000, availablePaise: 400_000 });
    expect(await held({ agentId })).toBe(300_000);

    // Cancelling the top-up would leave it 2,00,000 below zero, beyond the 1,00,000 allowed.
    const topUpId = topped.body.entries[0].id;
    expect(
      (await admin.post(`/wallets/entries/${topUpId}/cancel`, { reason: 'Wrong agent' })).body
        .message,
    ).toMatch(/beyond the credit/);
    // Cancelling the refund instead puts the money back, and reverses its voucher.
    const refundId = back.body.entries[0].id;
    expect(
      (await ops.post(`/wallets/entries/${refundId}/cancel`, { reason: 'Not paid out' })).status,
    ).toBe(403);
    const undone = await admin.post(`/wallets/entries/${refundId}/cancel`, {
      reason: 'Not paid out',
    });
    expect(undone.status, JSON.stringify(undone.body)).toBe(200);
    expect(undone.body.balancePaise).toBe(500_000);
    expect(await held({ agentId })).toBe(500_000);
    expect(await prisma.auditLog.count({ where: { entityType: 'Wallet' } })).toBe(4);
  });

  it('lists wallets, and shows customers and agents only their own', async () => {
    await add(admin, {});
    await add(admin, { holder: 'PARTY', holderId: partyId, amountPaise: 100_000 });
    const all = (await admin.get('/wallets')).body;
    expect(all.map((w: { name: string }) => w.name)).toEqual(['HWH Agent', 'Shah Traders']);
    expect((await admin.get('/wallets?holder=PARTY')).body).toHaveLength(1);
    expect(await held({ partyId })).toBe(100_000);

    const roles = await roleIds(admin);
    const signIn = async (email: string) =>
      (
        await request(app.getHttpServer())
          .post('/auth/login')
          .send({ tenantSlug: 'naad', email, password: 'temporary-123' })
      ).body.accessToken as string;
    await admin.post('/users', {
      name: 'HWH Login',
      email: 'hwh@naad.example',
      accessRoleId: roles.AGENT,
      agentId,
      password: 'temporary-123',
    });
    const agentToken = await signIn('hwh@naad.example');
    const mine = await request(app.getHttpServer())
      .get('/agent/wallet')
      .set('Authorization', `Bearer ${agentToken}`);
    expect(mine.body).toMatchObject({ name: 'HWH Agent', balancePaise: 500_000 });

    const made = await admin.post(`/parties/${partyId}/portal-users`, {
      name: 'Asha',
      email: 'asha@shah.test',
    });
    const customer = (
      await request(app.getHttpServer()).post('/auth/login').send({
        tenantSlug: 'naad',
        email: 'asha@shah.test',
        password: made.body.temporaryPassword,
      })
    ).body.accessToken as string;
    const theirs = await request(app.getHttpServer())
      .get('/portal/wallet')
      .set('Authorization', `Bearer ${customer}`);
    expect(theirs.body).toMatchObject({ name: 'Shah Traders', balancePaise: 100_000 });
    expect((await ops.get('/portal/wallet')).status).toBe(403);
  });
});
