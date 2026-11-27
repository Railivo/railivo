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
let branchId: string;
let st: Record<string, string>;
let agentId: string;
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
  for (const code of ['RJT', 'HWH'])
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
  // ₹20/kg: 10 kg is ₹200 freight.
  await admin.post('/rates', {
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    ratePerKgPaise: 2000,
  });
  agentId = (
    await admin.post('/agents', { name: 'HWH Agent', phone: '9999999999', stationIds: [st.HWH] })
  ).body.id;
});

/** Books a paid bilty, moves it by load to the destination and delivers it. */
async function delivered(consignor: Record<string, unknown> = { name: 'Sender' }) {
  const made = await ops.post('/bilties', {
    branchId,
    mode: 'RAIL',
    biltyDate: today,
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    consignor,
    consignee: { name: 'Receiver' },
    packages: 2,
    actualWeightGrams: 10_000,
    chargeableWeightGrams: 10_000,
    rateBasis: 'PER_KG',
    paymentType: 'PAID',
    deliveryType: 'STATION',
    riskType: 'OWNER',
  });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const b = made.body as { id: string; number: string };
  const load = (
    await ops.post('/loads', {
      branchId,
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      destinationAgentId: agentId,
      trainNumber: '22957',
    })
  ).body;
  await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [b.id] });
  await ops.post(`/loads/${load.id}/loaded`, { reportedBy: 'Agent by phone' });
  await ops.post(`/loads/${load.id}/arrived`, {});
  await ops.post(`/loads/${load.id}/receive`, {});
  const res = await ops.post(`/bilties/${b.id}/deliver`, { receiverName: 'Ramesh' });
  expect(res.status, JSON.stringify(res.body)).toBe(204);
  return b;
}

const earned = (biltyId: string) =>
  prisma.commission.findMany({ where: { biltyId }, orderBy: { earner: 'asc' } });

const rule = (extra: Record<string, unknown>) => ({
  name: 'Destination agents',
  earner: 'DESTINATION_AGENT',
  basis: 'PERCENT_OF_FREIGHT',
  value: 200,
  ...extra,
});

describe('commissions', () => {
  it('earns nothing until the company sets rules, which only settings editors can', async () => {
    expect(await earned((await delivered()).id)).toEqual([]);
    expect((await ops.post('/commission-rules', rule({}))).status).toBe(403);
    expect((await admin.post('/commission-rules', rule({ value: 0 }))).status).toBe(400);
    // A named agent must be this company's.
    expect((await other.post('/commission-rules', rule({ earnerId: agentId }))).body.message).toBe(
      'Agent not found',
    );
    const made = await admin.post('/commission-rules', rule({}));
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body).toMatchObject({ earnerRef: null, party: null, isActive: true });
    expect((await other.get('/commission-rules')).body).toEqual([]);
    expect(await prisma.auditLog.count({ where: { action: 'commission_rule.created' } })).toBe(1);
  });

  it('pays each earner by their most specific rule when the bilty is delivered', async () => {
    const general = (await admin.post('/commission-rules', rule({}))).body;
    await admin.post(
      '/commission-rules',
      rule({ name: 'Booking staff', earner: 'STAFF', basis: 'PER_BILTY', value: 1_000 }),
    );
    // 2% of ₹200 freight for the agent; ₹10 for whoever booked it.
    const first = await delivered();
    expect(await earned(first.id)).toMatchObject([
      {
        earner: 'DESTINATION_AGENT',
        earnerId: agentId,
        earnerName: 'HWH Agent',
        ruleName: 'Destination agents',
        rateText: '2% of freight',
        amountPaise: 400,
      },
      {
        earner: 'STAFF',
        ruleName: 'Booking staff',
        rateText: '₹10.00 per bilty',
        amountPaise: 1_000,
      },
    ]);

    // A rule for this agent beats the general one; one for this agent and customer beats both.
    await admin.post(
      '/commission-rules',
      rule({ name: 'HWH Agent', earnerId: agentId, basis: 'PER_KG', value: 150 }),
    );
    const shah = (await admin.post('/parties', { name: 'Shah Traders' })).body;
    await admin.post(
      '/commission-rules',
      rule({
        name: 'HWH Agent for Shah',
        earnerId: agentId,
        partyId: shah.id,
        basis: 'PER_PACKAGE',
        value: 500,
      }),
    );
    const second = await delivered();
    expect((await earned(second.id))[0]).toMatchObject({
      ruleName: 'HWH Agent',
      amountPaise: 1_500,
    });
    const third = await delivered({ partyId: shah.id, name: 'Shah Traders' });
    expect((await earned(third.id))[0]).toMatchObject({
      ruleName: 'HWH Agent for Shah',
      amountPaise: 1_000,
    });

    // Changing or switching off a rule leaves what was earned as it was.
    await admin.put(`/commission-rules/${general.id}`, rule({ value: 900, isActive: false }));
    expect((await earned(first.id))[0]).toMatchObject({ amountPaise: 400 });

    // The report lists every commission, with the total.
    const report = (await admin.get(`/reports/commissions?from=${today}&to=${today}`)).body;
    expect(report.rows).toHaveLength(6);
    expect(report.totals.amount).toBe(400 + 1_500 + 1_000 + 3 * 1_000);
    expect(report.rows[0]).toMatchObject({ who: 'HWH Agent', as: 'Agent at the destination' });
  });

  it('shows an agent their own commissions by month, in their area', async () => {
    await admin.post('/commission-rules', rule({ basis: 'PER_BILTY', value: 2_500 }));
    const roles = await roleIds(admin);
    const login = async (email: string, agent: string) => {
      await admin.post('/users', {
        name: email,
        email,
        accessRoleId: roles.AGENT,
        agentId: agent,
        password: 'temporary-123',
      });
      const token = (
        await request(app.getHttpServer())
          .post('/auth/login')
          .send({ tenantSlug: 'naad', email, password: 'temporary-123' })
      ).body.accessToken as string;
      return (path: string) =>
        request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`);
    };
    const hwh = await login('hwh@naad.example', agentId);
    const otherAgent = (
      await admin.post('/agents', { name: 'DEE Agent', phone: '9999999998', stationIds: [st.HWH] })
    ).body.id;
    const dee = await login('dee@naad.example', otherAgent);

    const b = await delivered();
    await delivered();
    const month = today.slice(0, 7);
    const mine = (await hwh('/agent/commissions')).body;
    expect(mine).toMatchObject({
      month,
      totalPaise: 5_000,
      months: [{ month, totalPaise: 5_000, bilties: 2 }],
    });
    expect(mine.rows).toHaveLength(2);
    expect(mine.rows.map((r: { biltyNumber: string }) => r.biltyNumber)).toContain(b.number);
    expect(mine.rows[0]).toMatchObject({
      earner: 'DESTINATION_AGENT',
      rateText: '₹25.00 per bilty',
    });

    // Another agent sees only theirs; an empty month is empty; office logins can't use it.
    expect((await dee('/agent/commissions')).body).toMatchObject({ totalPaise: 0, rows: [] });
    expect((await hwh('/agent/commissions?month=2020-01')).body).toMatchObject({
      month: '2020-01',
      totalPaise: 0,
    });
    expect((await ops.get('/agent/commissions')).status).toBe(403);
  });

  it('pays commissions out, posting them to the books, and can cancel a payment', async () => {
    await admin.post('/commission-rules', rule({ basis: 'PER_BILTY', value: 2_500 }));
    await admin.post(
      '/commission-rules',
      rule({ name: 'Booking staff', earner: 'STAFF', basis: 'PER_BILTY', value: 1_000 }),
    );
    await delivered();
    await delivered();

    // What a ledger is owed: credits less debits.
    const owed = async (where: { agentId?: string; systemKey?: string }) => {
      const ledger = await prisma.ledger.findFirstOrThrow({ where });
      const lines = await prisma.voucherLine.findMany({ where: { ledgerId: ledger.id } });
      return lines.reduce((s, l) => s + Number(l.creditPaise) - Number(l.debitPaise), 0);
    };
    expect(await owed({ agentId })).toBe(5_000);
    expect(await owed({ systemKey: 'STAFF_COMMISSION_PAYABLE' })).toBe(2_000);
    expect(-(await owed({ systemKey: 'COMMISSION' }))).toBe(7_000);

    const toPay = (await admin.get('/commission-payouts')).body;
    expect(toPay.payees).toHaveLength(2);
    const agent = toPay.payees.find((p: { payee: string }) => p.payee === 'AGENT');
    expect(agent).toMatchObject({ payeeId: agentId, name: 'HWH Agent', unpaidPaise: 5_000 });
    const ids = agent.commissions.map((c: { id: string }) => c.id);
    const staff = toPay.payees.find((p: { payee: string }) => p.payee === 'STAFF');

    const pay = (client: Client, body: Record<string, unknown>) =>
      client.post('/commission-payouts', {
        payee: 'AGENT',
        payeeId: agentId,
        commissionIds: ids,
        paidOn: today,
        mode: 'UPI',
        reference: 'UTR123',
        ...body,
      });
    // Operations has no Edit on accounts; staff commissions can't be paid as the agent's.
    expect((await pay(ops, {})).status).toBe(403);
    expect(
      (await pay(admin, { commissionIds: [...ids, staff.commissions[0].id] })).body.message,
    ).toMatch(/someone else/);

    const paid = await pay(admin, {});
    expect(paid.status, JSON.stringify(paid.body)).toBe(201);
    expect(paid.body).toMatchObject({ amountPaise: 5_000, commissions: 2, mode: 'UPI' });
    expect(await owed({ agentId })).toBe(0);
    expect((await pay(admin, {})).status).toBe(400);
    expect((await admin.get('/commission-payouts')).body.payees).toHaveLength(1);

    // Cancelling makes them unpaid again and reverses the payment in the books.
    const cancelled = await admin.post(`/commission-payouts/${paid.body.id}/cancel`, {
      reason: 'Paid to the wrong UPI',
    });
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(cancelled.body.cancelledAt).toBeTruthy();
    expect(await owed({ agentId })).toBe(5_000);
    expect((await admin.get('/commission-payouts')).body.payees).toHaveLength(2);
    expect(
      await prisma.auditLog.count({
        where: { action: { in: ['commission_payment.recorded', 'commission_payment.cancelled'] } },
      }),
    ).toBe(2);
  });
});
