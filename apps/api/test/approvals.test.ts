import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Client;
let ops: Client;
let branchId: string;
let tenantId: string;
let st: Record<string, string>;

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  const naad = await prisma.tenant.create({ data: { slug: 'naad', name: 'Naad Logistics' } });
  tenantId = naad.id;
  admin = await loginAs(app, prisma, naad, ['ADMIN']);
  ops = await loginAs(app, prisma, naad, ['OPS']);
  branchId = (
    await admin.post('/branches', { code: 'RJT', name: 'Rajkot', city: 'Rajkot', stateCode: '24' })
  ).body.id;
  st = {};
  for (const code of ['RJT', 'HWH'])
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
  // The rate master: ₹20/kg, so 10 kg costs ₹200.
  await admin.post('/rates', {
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    ratePerKgPaise: 2000,
  });
});

const floor = (percent: number | null) =>
  prisma.companyProfile.update({ where: { tenantId }, data: { floorDiscountPercent: percent } });

const input = (fixedAmountPaise: number) => ({
  branchId,
  mode: 'RAIL',
  biltyDate: '2026-11-13',
  originStationId: st.RJT,
  destinationStationId: st.HWH,
  consignor: { name: 'Sender' },
  consignee: { name: 'Receiver' },
  packages: 1,
  actualWeightGrams: 10_000,
  chargeableWeightGrams: 10_000,
  rateBasis: 'FIXED',
  fixedAmountPaise,
  paymentType: 'PAID',
  deliveryType: 'STATION',
  riskType: 'OWNER',
});

describe('approvals: freight below the floor', () => {
  it('holds a cheap bilty until a manager approves; a fixed price releases it', async () => {
    await admin.get('/settings/company');
    // No floor: any price goes.
    expect((await ops.post('/bilties', input(5_000))).body.status).toBe('LR_GENERATED');
    await floor(10);
    // Within 10% of ₹200: fine.
    expect((await ops.post('/bilties', input(18_000))).body.status).toBe('LR_GENERATED');

    // 25% below: booked, but held, with a request.
    const made = await ops.post('/bilties', input(15_000));
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const b = made.body;
    expect(b.status).toBe('ON_HOLD');
    let pending = (await ops.get('/approvals?status=PENDING')).body;
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      kind: 'BELOW_FLOOR',
      entity: { label: b.number },
      details: {
        freightPaise: 15_000,
        masterFreightPaise: 20_000,
        discountPercent: 25,
        floorPercent: 10,
      },
      canDecide: false,
    });
    // Managers get a task for it (Admin role by default), at high priority.
    const priceTask = async () =>
      (
        (await admin.get('/office-tasks?view=mine')).body as { title: string; priority: string }[]
      ).find((t) => t.title === `Approve or reject the hold on ${b.number}`);
    expect(await priceTask()).toMatchObject({ priority: 'HIGH' });
    // A held bilty can't go on a load.
    const load = (
      await ops.post('/loads', {
        branchId,
        originStationId: st.RJT,
        destinationStationId: st.HWH,
        trainNumber: '22957',
      })
    ).body;
    expect((await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [b.id] })).status).toBe(400);

    // Ops can't decide; a manager rejects only with a reason; the bilty stays held.
    expect((await ops.post(`/approvals/${pending[0].id}/decide`, { approve: true })).status).toBe(
      403,
    );
    expect(
      (await admin.post(`/approvals/${pending[0].id}/decide`, { approve: false })).status,
    ).toBe(400);
    expect(
      (
        await admin.post(`/approvals/${pending[0].id}/decide`, {
          approve: false,
          note: 'Too low for this route',
        })
      ).status,
    ).toBe(204);
    expect((await ops.get(`/bilties/${b.id}`)).body.status).toBe('ON_HOLD');

    // Priced within the floor: released by itself.
    expect((await ops.put(`/bilties/${b.id}`, input(19_000))).body.status).toBe('LR_GENERATED');
    expect((await ops.get('/approvals?status=PENDING')).body).toEqual([]);

    // Too low again: held and asked again; this time approved and released.
    expect((await ops.put(`/bilties/${b.id}`, input(10_000))).body.status).toBe('ON_HOLD');
    pending = (await admin.get(`/approvals?status=PENDING&entityId=${b.id}`)).body;
    expect(pending[0]).toMatchObject({ details: { discountPercent: 50 }, canDecide: true });
    expect((await admin.post(`/approvals/${pending[0].id}/decide`, { approve: true })).status).toBe(
      204,
    );
    expect((await ops.get(`/bilties/${b.id}`)).body.status).toBe('LR_GENERATED');
    // Decided: the task closes by itself.
    expect(await priceTask()).toBeUndefined();
    // Decided once only.
    expect((await admin.post(`/approvals/${pending[0].id}/decide`, { approve: true })).status).toBe(
      400,
    );

    const history = (await ops.get(`/approvals?entityId=${b.id}`)).body.map(
      (a: { status: string }) => a.status,
    );
    expect(history).toEqual(['APPROVED', 'REJECTED']);
    expect(await prisma.auditLog.count({ where: { action: 'approval.requested' } })).toBe(2);
  });
});

describe('approvals: over the credit limit', () => {
  it('holds a TBB bilty that takes the customer over their limit until a manager approves', async () => {
    const party = (
      await admin.post('/parties', {
        name: 'Shah Traders',
        isCreditCustomer: true,
        creditCycle: 'MONTHLY',
        creditLimitPaise: 50_000,
      })
    ).body;
    expect(party.creditLimitPaise).toBe(50_000);
    const tbb = (fixedAmountPaise: number) => ({
      ...input(fixedAmountPaise),
      paymentType: 'TBB',
      billTo: 'CONSIGNOR',
      consignor: { partyId: party.id, name: 'Shah Traders' },
    });

    const first = (await ops.post('/bilties', tbb(20_000))).body;
    expect(first.status).toBe('LR_GENERATED');
    // A paid bilty isn't credit: it doesn't count.
    expect(
      (
        await ops.post('/bilties', {
          ...input(40_000),
          consignor: { partyId: party.id, name: 'Shah Traders' },
        })
      ).body.status,
    ).toBe('LR_GENERATED');

    const over = (await ops.post('/bilties', tbb(40_000))).body;
    expect(over.status).toBe('ON_HOLD');
    const pending = (await admin.get(`/approvals?status=PENDING&entityId=${over.id}`)).body;
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      kind: 'OVER_CREDIT_LIMIT',
      details: {
        partyName: 'Shah Traders',
        limitPaise: 50_000,
        owedPaise: 21_000,
        biltyPaise: 42_000,
      },
      canDecide: true,
    });

    expect((await admin.post(`/approvals/${pending[0].id}/decide`, { approve: true })).status).toBe(
      204,
    );
    expect((await ops.get(`/bilties/${over.id}`)).body.status).toBe('LR_GENERATED');
    const events = (await ops.get(`/bilties/${over.id}/events`)).body as { note: string }[];
    expect(events.at(-1)?.note).toBe('Credit approved');

    // The yes covers the bilty as approved; it is asked again only if it grows.
    expect((await ops.put(`/bilties/${over.id}`, tbb(40_000))).body.status).toBe('LR_GENERATED');
    expect((await ops.put(`/bilties/${over.id}`, tbb(45_000))).body.status).toBe('ON_HOLD');
    // Brought within the limit: the request is withdrawn and the bilty released.
    expect((await ops.put(`/bilties/${over.id}`, tbb(10_000))).body.status).toBe('LR_GENERATED');
    expect((await admin.get('/approvals?status=PENDING')).body).toEqual([]);
  });
});
