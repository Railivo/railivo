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
    ).toMatch(/not enough/);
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

  it('pays a bilty from its customer’s wallet within their credit, and can undo it', async () => {
    const branchId = (
      await admin.post('/branches', {
        code: 'RJT',
        name: 'Rajkot',
        city: 'Rajkot',
        stateCode: '24',
      })
    ).body.id;
    const rjt = (await admin.post('/stations', { code: 'RJT', name: 'RJT', cityName: 'Rajkot' }))
      .body.id;
    const hwh = (await prisma.station.findFirstOrThrow({ where: { code: 'HWH' } })).id;
    const book = async (consignor: Record<string, unknown>) => {
      const res = await ops.post('/bilties', {
        branchId,
        mode: 'RAIL',
        biltyDate: today,
        originStationId: rjt,
        destinationStationId: hwh,
        consignor,
        consignee: { name: 'Receiver' },
        packages: 1,
        actualWeightGrams: 10_000,
        chargeableWeightGrams: 10_000,
        rateBasis: 'FIXED',
        fixedAmountPaise: 100_000,
        paymentType: 'PAID',
        deliveryType: 'STATION',
        riskType: 'OWNER',
      });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      return res.body as { id: string; number: string };
    };
    const b = await book({ partyId, name: 'Shah Traders' });
    // ₹1,000 freight + 5% GST = ₹1,050 due.
    let option = (await ops.get(`/bilties/${b.id}/wallet`)).body;
    expect(option).toMatchObject({
      partyId,
      name: 'Shah Traders',
      duePaise: 105_000,
      availablePaise: 0,
    });
    // A bilty for a walk-in customer has no wallet.
    const walkIn = await book({ name: 'Walk-in' });
    const walkInParty = (await prisma.bilty.findUniqueOrThrow({ where: { id: walkIn.id } }))
      .consignorPartyId;
    expect(walkInParty).toBeTruthy();

    // Empty wallet: refused; with ₹500 and ₹600 credit it can pay ₹1,050.
    expect((await ops.post(`/bilties/${b.id}/wallet-payment`, {})).body.message).toMatch(
      /not enough/,
    );
    await add(admin, { holder: 'PARTY', holderId: partyId, amountPaise: 50_000 });
    await admin.put('/wallets/credit', {
      holder: 'PARTY',
      holderId: partyId,
      creditLimitPaise: 60_000,
    });
    expect(
      (await ops.post(`/bilties/${b.id}/wallet-payment`, { amountPaise: 105_001 })).body.message,
    ).toMatch(/more than what is due/);
    const paid = await ops.post(`/bilties/${b.id}/wallet-payment`, {});
    expect(paid.status, JSON.stringify(paid.body)).toBe(201);
    expect(paid.body).toMatchObject({ duePaise: 0, availablePaise: 5_000 });
    expect((await ops.get(`/bilties/${b.id}`)).body.outstandingPaise).toBe(0);
    expect((await admin.get(`/wallets/PARTY/${partyId}`)).body).toMatchObject({
      balancePaise: -55_000,
      entries: [
        expect.objectContaining({
          kind: 'SPEND',
          amountPaise: -105_000,
          bilty: { id: b.id, number: b.number },
        }),
        expect.objectContaining({ kind: 'TOPUP', amountPaise: 50_000 }),
      ],
    });
    // No voucher for it: the customer's ledger already has the sale and the money added.
    expect(await held({ partyId })).toBe(50_000 - 105_000);

    // Undoing needs Deliveries: Full; it puts the money back and the bilty is due again.
    option = paid.body;
    const entryId = option.payments[0].id;
    expect(
      (await ops.post(`/bilties/wallet-payments/${entryId}/undo`, { reason: 'Wrong bilty' }))
        .status,
    ).toBe(403);
    const undone = await admin.post(`/bilties/wallet-payments/${entryId}/undo`, {
      reason: 'Wrong bilty',
    });
    expect(undone.status, JSON.stringify(undone.body)).toBe(200);
    expect(undone.body).toMatchObject({ duePaise: 105_000, availablePaise: 110_000 });
    expect(undone.body.payments[0].cancelledAt).toBeTruthy();

    // The customer pays it themselves from their portal, only for bilties billed to them.
    const made = await admin.post(`/parties/${partyId}/portal-users`, {
      name: 'Asha',
      email: 'asha@shah.test',
    });
    const token = (
      await request(app.getHttpServer()).post('/auth/login').send({
        tenantSlug: 'naad',
        email: 'asha@shah.test',
        password: made.body.temporaryPassword,
      })
    ).body.accessToken as string;
    const portal = (path: string) =>
      request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${token}`).send({});
    expect((await portal(`/portal/bilties/${walkIn.id}/wallet-payment`)).status).toBe(404);
    const self = await portal(`/portal/bilties/${b.id}/wallet-payment`);
    expect(self.status, JSON.stringify(self.body)).toBe(201);
    expect(self.body.duePaise).toBe(0);
    expect(
      await prisma.auditLog.count({
        where: { action: { in: ['wallet.spend', 'wallet.spend_undone'] } },
      }),
    ).toBe(3);
  });

  it('pays a whole bill from the wallet in one go, one entry per bilty', async () => {
    const branchId = (
      await admin.post('/branches', {
        code: 'RJT',
        name: 'Rajkot',
        city: 'Rajkot',
        stateCode: '24',
      })
    ).body.id;
    const rjt = (await admin.post('/stations', { code: 'RJT', name: 'RJT', cityName: 'Rajkot' }))
      .body.id;
    const hwh = (await prisma.station.findFirstOrThrow({ where: { code: 'HWH' } })).id;
    const book = async () =>
      (
        await ops.post('/bilties', {
          branchId,
          mode: 'RAIL',
          biltyDate: today,
          originStationId: rjt,
          destinationStationId: hwh,
          consignor: { partyId, name: 'Shah Traders' },
          consignee: { name: 'Receiver' },
          packages: 1,
          actualWeightGrams: 10_000,
          chargeableWeightGrams: 10_000,
          rateBasis: 'FIXED',
          fixedAmountPaise: 100_000,
          paymentType: 'PAID',
          deliveryType: 'STATION',
          riskType: 'OWNER',
        })
      ).body as { id: string; number: string };
    const a = await book();
    const b = await book();
    const bill = await admin.post('/invoices', {
      branchId,
      partyId,
      invoiceDate: today,
      periodFrom: today,
      periodTo: today,
      dueInDays: 15,
      biltyIds: [a.id, b.id],
    });
    expect(bill.status, JSON.stringify(bill.body)).toBe(201);
    const id = bill.body.id as string;

    expect((await ops.get(`/invoices/${id}/wallet`)).body).toMatchObject({
      duePaise: 210_000,
      availablePaise: 0,
    });
    // ₹1,000 in the wallet and ₹1,000 credit: not enough for ₹2,100, and nothing is paid.
    const wallet = { holder: 'PARTY', holderId: partyId };
    await add(admin, { ...wallet, amountPaise: 100_000 });
    await admin.put('/wallets/credit', { ...wallet, creditLimitPaise: 100_000 });
    expect((await ops.post(`/invoices/${id}/wallet-payment`)).status).toBe(400);
    expect((await ops.get(`/bilties/${a.id}`)).body.outstandingPaise).toBe(105_000);

    await admin.put('/wallets/credit', { ...wallet, creditLimitPaise: 150_000 });
    const paid = await ops.post(`/invoices/${id}/wallet-payment`);
    expect(paid.status, JSON.stringify(paid.body)).toBe(201);
    expect(paid.body).toMatchObject({ duePaise: 0, availablePaise: 40_000 });
    expect((await ops.get(`/invoices/${id}`)).body.status).toBe('PAID');
    const entries = (await admin.get(`/wallets/PARTY/${partyId}`)).body.entries;
    const spends = entries.filter((e: { kind: string }) => e.kind === 'SPEND');
    expect(spends).toHaveLength(2);
    expect(spends[0].note).toBe(`Bill ${bill.body.number}`);
    expect((await ops.post(`/invoices/${id}/wallet-payment`)).body.message).toMatch(
      /Nothing is due/,
    );

    // One bilty's payment can be undone on its own; the bill is part paid again.
    const option = (await ops.get(`/bilties/${a.id}/wallet`)).body;
    await admin.post(`/bilties/wallet-payments/${option.payments[0].id}/undo`, {
      reason: 'Disputed',
    });
    expect((await ops.get(`/invoices/${id}`)).body.status).toBe('PART_PAID');
    expect((await ops.get(`/invoices/${id}/wallet`)).body.duePaise).toBe(105_000);
  });

  it('makes tasks for customer wallets long in credit and agents at their limit', async () => {
    const tasks = async () =>
      (
        (await admin.get('/office-tasks?view=all')).body as {
          title: string;
          link: { href: string } | null;
        }[]
      )
        .filter((t) => /wallet|limit reached/.test(t.title))
        .map((t) => [t.title, t.link?.href]);
    const customer = { holder: 'PARTY', holderId: partyId };
    await admin.put('/wallets/credit', { ...customer, creditLimitPaise: 100_000 });
    // Below zero, but only just: no task until three days have passed.
    await prisma.wallet.updateMany({ where: { partyId }, data: { balancePaise: -20_000 } });
    expect(await tasks()).toEqual([]);
    await prisma.wallet.updateMany({
      where: { partyId },
      data: { updatedAt: new Date(Date.now() - 4 * 24 * 3600_000) },
    });
    expect(await tasks()).toEqual([
      ['Collect money for the wallet of Shah Traders', `/admin/wallets/PARTY/${partyId}`],
    ]);
    // Money added: the task closes by itself.
    await add(admin, { ...customer, amountPaise: 20_000 });
    expect(await tasks()).toEqual([]);

    // An agent with a ₹100 limit holding ₹100 of To Pay cash has no room left.
    await admin.put('/wallets/credit', {
      holder: 'AGENT',
      holderId: agentId,
      creditLimitPaise: 10_000,
    });
    const wallet = await prisma.wallet.findFirstOrThrow({ where: { agentId } });
    const tenantId = wallet.tenantId;
    const branch = await admin.post('/branches', {
      code: 'RJT',
      name: 'Rajkot',
      city: 'Rajkot',
      stateCode: '24',
    });
    // A collection held by the agent, as the office would record it.
    await prisma.collection.create({
      data: {
        tenantId,
        biltyId: (
          await ops.post('/bilties', {
            branchId: branch.body.id,
            mode: 'RAIL',
            biltyDate: today,
            originStationId: (
              await admin.post('/stations', { code: 'RJT', name: 'RJT', cityName: 'Rajkot' })
            ).body.id,
            destinationStationId: (
              await prisma.station.findFirstOrThrow({ where: { code: 'HWH' } })
            ).id,
            consignor: { name: 'Sender' },
            consignee: { name: 'Receiver' },
            packages: 1,
            actualWeightGrams: 10_000,
            chargeableWeightGrams: 10_000,
            rateBasis: 'FIXED',
            fixedAmountPaise: 100_000,
            paymentType: 'TO_PAY',
            deliveryType: 'STATION',
            riskType: 'OWNER',
          })
        ).body.id,
        branchId: branch.body.id,
        amountPaise: 10_000,
        mode: 'CASH',
        collectedBy: 'AGENT',
        agentId,
        agentDuePaise: 10_000,
        receivedOn: new Date(today),
      },
    });
    expect(await tasks()).toEqual([
      ['Ask HWH Agent to send To Pay money (limit reached)', `/admin/wallets/AGENT/${agentId}`],
    ]);
  });
});
