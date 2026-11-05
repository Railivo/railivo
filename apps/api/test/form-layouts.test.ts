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

const bilty = (extra: Record<string, unknown> = {}) => ({
  branchId,
  mode: 'RAIL',
  biltyDate: '2026-10-25',
  originStationId: st.RJT,
  destinationStationId: st.HWH,
  consignor: { name: 'Sender' },
  consignee: { name: 'Receiver', mobile: '9830000001' },
  packages: 2,
  actualWeightGrams: 10_000,
  chargeableWeightGrams: 10_000,
  rateBasis: 'FIXED',
  fixedAmountPaise: 100_000,
  paymentType: 'PAID',
  deliveryType: 'STATION',
  riskType: 'OWNER',
  ...extra,
});

describe('form layouts', () => {
  it('requires the fields a company chose, on every bilty saved', async () => {
    expect((await ops.get('/settings/form-layouts')).body.bilty.fields.invoiceNumber).toEqual({
      label: 'Invoice no.',
      hidden: false,
      required: false,
    });
    const layout = {
      bilty: {
        sections: [{ key: 'documents', label: 'Papers' }],
        fields: [
          { key: 'invoiceNumber', label: 'Customer bill no.', required: true },
          { key: 'remarks', hidden: true },
        ],
        defaults: { paymentType: 'PAID' },
      },
    };
    expect((await ops.put('/settings/form-layouts', layout)).status).toBe(403);
    const saved = await admin.put('/settings/form-layouts', layout);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.bilty.sections[0]).toEqual({ key: 'documents', label: 'Papers' });
    expect(
      await prisma.auditLog.count({ where: { action: 'settings.form_layouts_updated' } }),
    ).toBe(1);

    const refused = await ops.post('/bilties', bilty());
    expect(refused.status).toBe(400);
    expect(refused.body.issues).toEqual([
      { path: 'invoiceNumber', message: 'Enter Customer bill no.' },
    ]);
    const made = await ops.post('/bilties', bilty({ invoiceNumber: 'INV-7' }));
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    // Editing keeps the rule.
    expect((await ops.put(`/bilties/${made.body.id}`, bilty({ invoiceNumber: '' }))).status).toBe(
      400,
    );

    expect(
      (
        await admin.put('/settings/form-layouts', {
          bilty: { fields: [{ key: 'remarks', hidden: true, required: true }] },
        })
      ).status,
    ).toBe(400);
  });
});
