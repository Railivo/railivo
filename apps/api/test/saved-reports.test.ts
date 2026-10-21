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
let st: Record<string, string>;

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
  branchId = (
    await admin.post('/branches', { code: 'RJT', name: 'Rajkot', city: 'Rajkot', stateCode: '24' })
  ).body.id;
  st = {};
  for (const code of ['RJT', 'HWH'])
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
});

async function bilty(paymentType: 'PAID' | 'TO_PAY', rupees: number) {
  const res = await ops.post('/bilties', {
    branchId,
    mode: 'RAIL',
    biltyDate: today,
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    consignor: { name: 'Sender' },
    consignee: { name: 'Receiver', mobile: '9830000001' },
    packages: 2,
    actualWeightGrams: 10_000,
    chargeableWeightGrams: 10_000,
    rateBasis: 'FIXED',
    fixedAmountPaise: rupees * 100,
    paymentType,
    deliveryType: 'STATION',
    riskType: 'OWNER',
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
}

const byPayment = {
  name: 'Bookings by payment',
  reportKey: 'bilty-register',
  filters: { period: 'this_month' },
  layout: {
    groupBy: 'payment',
    columns: [{ key: 'payment', label: 'Paid how' }, { key: '_count' }, { key: 'packages' }],
  },
};

describe('saved reports', () => {
  it('runs a catalogue report with the saved filters and layout', async () => {
    await bilty('PAID', 1000);
    await bilty('PAID', 500);
    await bilty('TO_PAY', 700);
    const saved = await ops.post('/saved-reports', byPayment);
    expect(saved.status, JSON.stringify(saved.body)).toBe(201);
    expect(saved.body).toMatchObject({
      reportTitle: 'Bilty register',
      mine: true,
      isShared: false,
    });

    const run = (await ops.get(`/saved-reports/${saved.body.id}/run`)).body;
    expect(run.query.from).toBe(`${today.slice(0, 8)}01`);
    expect(run.result.title).toBe('Bookings by payment');
    expect(run.result.columns.map((c: { label: string }) => c.label)).toEqual([
      'Paid how',
      'Rows',
      'Pkgs',
    ]);
    expect(run.result.rows).toHaveLength(2);
    expect(run.result.totals).toMatchObject({ _count: 3, packages: 6 });

    // A row condition, in rupees; one that names a missing column is refused with a reason.
    await ops.put(`/saved-reports/${saved.body.id}`, {
      ...byPayment,
      layout: { where: 'total > 900' },
    });
    expect((await ops.get(`/saved-reports/${saved.body.id}/run`)).body.result.rows).toHaveLength(1);
    await ops.put(`/saved-reports/${saved.body.id}`, {
      ...byPayment,
      layout: { where: 'nope > 1' },
    });
    const bad = await ops.get(`/saved-reports/${saved.body.id}/run`);
    expect(bad.status).toBe(400);
    expect(bad.body.message).toMatch(/row condition/);
  });

  it('keeps reports private unless shared, and sharing needs full access', async () => {
    const mine = (await ops.post('/saved-reports', byPayment)).body;
    expect((await admin.get('/saved-reports')).body).toEqual([]);
    expect((await admin.get(`/saved-reports/${mine.id}`)).status).toBe(404);
    expect((await ops.post('/saved-reports', { ...byPayment, isShared: true })).status).toBe(403);
    // Reports the person can't see can't be saved either.
    expect(
      (await ops.post('/saved-reports', { ...byPayment, reportKey: 'audit-log' })).status,
    ).toBe(403);

    const shared = (await admin.post('/saved-reports', { ...byPayment, isShared: true })).body;
    const list = (await ops.get('/saved-reports?reportKey=bilty-register')).body;
    expect(list.map((r: { id: string; mine: boolean }) => [r.id, r.mine])).toEqual(
      expect.arrayContaining([
        [mine.id, true],
        [shared.id, false],
      ]),
    );
    expect((await ops.put(`/saved-reports/${shared.id}`, byPayment)).status).toBe(403);
    expect((await ops.delete(`/saved-reports/${shared.id}`)).status).toBe(403);

    // Exporting needs reports:FULL and is audited.
    expect((await ops.get(`/saved-reports/${shared.id}/export`)).status).toBe(403);
    const file = await admin.get(`/saved-reports/${shared.id}/export?format=csv`);
    expect(file.status).toBe(200);
    expect(file.headers['content-disposition']).toMatch(/bookings-by-payment_/);
    expect(file.text).toContain('Paid how');
    expect(
      await prisma.auditLog.count({ where: { action: 'report.exported', entityId: shared.id } }),
    ).toBe(1);

    expect((await ops.delete(`/saved-reports/${mine.id}`)).status).toBe(204);
    expect((await ops.get(`/saved-reports/${mine.id}`)).status).toBe(404);
  });
});
