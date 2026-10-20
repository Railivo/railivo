import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Awaited<ReturnType<typeof loginAs>>;
let ops: Awaited<ReturnType<typeof loginAs>>;
let branchId: string;
let st: Record<string, string>;
const today = '2026-10-20';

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
  await admin.post('/rates', {
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    ratePerKgPaise: 2000,
  });
});

const field = (d: Record<string, unknown>) =>
  admin.post('/custom-fields', { entity: 'BILTY', label: 'Field', type: 'TEXT', ...d });

function bilty(extra: Record<string, unknown> = {}) {
  return ops.post('/bilties', {
    branchId,
    mode: 'RAIL',
    biltyDate: today,
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    consignor: { name: 'Sender' },
    consignee: { name: 'Receiver' },
    packages: 12,
    actualWeightGrams: 10000,
    chargeableWeightGrams: 10000,
    declaredValuePaise: 8_000_000,
    rateBasis: 'PER_KG',
    paymentType: 'PAID',
    deliveryType: 'STATION',
    riskType: 'OWNER',
    ...extra,
  });
}

describe('custom fields', () => {
  it('are set up in settings and checked on every bilty', async () => {
    expect(
      (
        await ops.post('/custom-fields', {
          entity: 'BILTY',
          key: 'po_number',
          label: 'PO',
          type: 'TEXT',
        })
      ).status,
    ).toBe(403);
    expect((await field({ key: 'po_number', label: 'PO number', required: true })).status).toBe(
      201,
    );
    expect(
      (
        await field({
          key: 'cover',
          label: 'Insured cover',
          type: 'MONEY',
          requiredWhen: 'declared_value >= 50000',
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await field({
          key: 'premium',
          label: 'Premium',
          type: 'FORMULA',
          formula: 'max(50, round(cover * 0.002, 2))',
          formulaFormat: 'MONEY',
          showOnPrint: true,
        })
      ).status,
    ).toBe(201);
    expect(
      (await field({ key: 'awb', label: 'AWB number', showWhen: "mode == 'AIR'", required: true }))
        .status,
    ).toBe(201);

    const missing = await bilty();
    expect(missing.status).toBe(400);
    expect(missing.body.issues.map((i: { path: string }) => i.path).sort()).toEqual([
      'customFields.cover',
      'customFields.po_number',
    ]);

    const ok = await bilty({
      customFields: { po_number: 'PO-77', cover: '80,000', awb: 'not for rail' },
    });
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect(ok.body.customFields).toEqual({ po_number: 'PO-77', cover: 8_000_000, premium: 160 });

    // Every office user can read the fields; the stored values come back with the bilty.
    expect(
      (await ops.get('/custom-fields?entity=BILTY')).body.map((f: { key: string }) => f.key),
    ).toEqual(['po_number', 'cover', 'premium', 'awb']);
    expect((await ops.get(`/bilties/${ok.body.id}`)).body.customFields.premium).toBe(160);

    // Fields marked "show in reports" become bilty register columns (formula money in paise).
    await admin.put(`/custom-fields/${(await ops.get('/custom-fields?entity=BILTY')).body[2].id}`, {
      entity: 'BILTY',
      key: 'premium',
      label: 'Premium',
      type: 'FORMULA',
      formula: 'max(50, round(cover * 0.002, 2))',
      formulaFormat: 'MONEY',
      showOnReport: true,
    });
    const register = (await ops.get(`/reports/bilty-register?from=${today}&to=${today}`)).body;
    expect(register.columns.at(-1)).toEqual({ key: 'cf_premium', label: 'Premium', type: 'money' });
    expect(register.rows[0].cf_premium).toBe(16_000);
  });

  it('refuses formulas and conditions it cannot read, and keeps keys fixed', async () => {
    const bad = await field({ key: 'calc', type: 'FORMULA', formula: 'packages * nonsense' });
    expect(bad.status).toBe(400);
    expect(bad.body.issues[0]).toMatchObject({
      path: 'formula',
      message: 'Unknown field: nonsense',
    });
    expect((await field({ key: 'when', showWhen: "mode == 'AIR" })).body.issues[0].path).toBe(
      'showWhen',
    );

    const f = (await field({ key: 'po_number', label: 'PO' })).body;
    expect((await admin.put(`/custom-fields/${f.id}`, { ...f, key: 'po_no' })).status).toBe(400);
    expect(
      (await admin.put(`/custom-fields/${f.id}`, { ...f, label: 'Purchase order' })).body.label,
    ).toBe('Purchase order');
    expect((await field({ key: 'po_number' })).status).toBe(409);
  });

  it('work on customers, stations, agents, leaseholders and loads too', async () => {
    await admin.post('/custom-fields', {
      entity: 'PARTY',
      key: 'credit_limit',
      label: 'Credit limit',
      type: 'MONEY',
      requiredWhen: 'is_credit_customer',
    });
    await admin.post('/custom-fields', {
      entity: 'STATION',
      key: 'platform',
      label: 'Parcel platform',
      type: 'NUMBER',
    });
    await admin.post('/custom-fields', { entity: 'AGENT', key: 'pan', label: 'PAN', type: 'TEXT' });
    await admin.post('/custom-fields', {
      entity: 'LEASEHOLDER',
      key: 'tender_no',
      label: 'Tender no.',
      type: 'TEXT',
    });
    await admin.post('/custom-fields', {
      entity: 'LOAD',
      key: 'seal',
      label: 'Seal number',
      type: 'TEXT',
      required: true,
    });

    expect(
      (
        await admin.post('/parties', {
          name: 'Big Buyer',
          isCreditCustomer: true,
          creditCycle: 'MONTHLY',
        })
      ).status,
    ).toBe(400);
    const party = await admin.post('/parties', {
      name: 'Big Buyer',
      isCreditCustomer: true,
      creditCycle: 'MONTHLY',
      customFields: { credit_limit: '2,00,000' },
    });
    expect(party.body.customFields).toEqual({ credit_limit: 20_000_000 });

    const station = await admin.put(`/stations/${st.HWH}`, {
      code: 'HWH',
      name: 'HWH',
      cityName: 'HWH',
      customFields: { platform: '9' },
    });
    expect(station.body.customFields).toEqual({ platform: 9 });
    expect(
      (
        await admin.post('/agents', {
          name: 'A',
          phone: '9999999999',
          customFields: { pan: 'ABCDE1234F' },
        })
      ).body.customFields,
    ).toEqual({ pan: 'ABCDE1234F' });
    expect(
      (
        await admin.post('/leaseholders', {
          name: 'L',
          source: 'IREPS',
          customFields: { tender_no: 'T-1' },
        })
      ).body.customFields,
    ).toEqual({ tender_no: 'T-1' });

    expect((await ops.post('/loads', { branchId, originStationId: st.RJT })).status).toBe(400);
    expect(
      (
        await ops.post('/loads', {
          branchId,
          originStationId: st.RJT,
          customFields: { seal: 'S-9' },
        })
      ).body.customFields,
    ).toEqual({ seal: 'S-9' });
  });
});
