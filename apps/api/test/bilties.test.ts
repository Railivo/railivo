import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

const NAAD_GSTIN = '24HNBPK4914G2Z4'; // Gujarat
const PUNJAB_GSTIN = '03ABCDE1234F1ZA';

let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Awaited<ReturnType<typeof loginAs>>;
let ops: Awaited<ReturnType<typeof loginAs>>;
let other: Awaited<ReturnType<typeof loginAs>>;
let branchId: string;
let rjt: string;
let hwh: string;

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  const naad = await prisma.tenant.create({ data: { slug: 'naad', name: 'Naad Logistics' } });
  const partner = await prisma.tenant.create({ data: { slug: 'partner', name: 'Partner Cargo' } });
  admin = await loginAs(app, prisma, naad, ['ADMIN']);
  ops = await loginAs(app, prisma, naad, ['OPS']);
  other = await loginAs(app, prisma, partner, ['ADMIN']);

  branchId = (
    await admin.post('/branches', {
      code: 'rjt',
      name: 'Rajkot',
      city: 'Rajkot',
      stateCode: '24',
      gstin: NAAD_GSTIN,
    })
  ).body.id;
  rjt = (await admin.post('/stations', { code: 'RJT', name: 'Rajkot', cityName: 'Rajkot' })).body
    .id;
  hwh = (await admin.post('/stations', { code: 'HWH', name: 'Howrah', cityName: 'Kolkata' })).body
    .id;
  await admin.post('/rates', {
    originStationId: rjt,
    destinationStationId: hwh,
    ratePerKgPaise: 2500,
  });
});

function railBilty(overrides: Record<string, unknown> = {}) {
  return {
    branchId,
    mode: 'RAIL',
    biltyDate: '2026-10-18',
    originStationId: rjt,
    destinationStationId: hwh,
    consignor: {
      name: 'Shree Traders',
      gstin: NAAD_GSTIN.replace('HNBPK4914G2Z4', 'HNBPK4914G2Z4'),
    },
    consignee: { name: 'Eastern Hardware', mobile: '9830000000' },
    packages: 4,
    packing: 'Wooden Box',
    contents: 'Hardware',
    actualWeightGrams: 12500,
    chargeableWeightGrams: 12500,
    rateBasis: 'PER_KG',
    paymentType: 'PAID',
    deliveryType: 'STATION',
    riskType: 'OWNER',
    ...overrides,
  };
}

describe('settings', () => {
  it('starts every company with sensible defaults', async () => {
    const company = (await ops.get('/settings/company')).body;
    expect(company).toMatchObject({
      legalName: 'Naad Logistics',
      tenantCode: 'NL',
      numberTemplate: '{TENANT}/{BRANCH}/{MODE}/{FY}/{SEQ}',
      printCopies: ['Shipper', 'Consignor', 'Consignee', 'Accounts'],
    });
    const modes = (await ops.get('/settings/modes')).body;
    expect(modes.map((m: { mode: string; enabled: boolean }) => [m.mode, m.enabled])).toEqual([
      ['RAIL', true],
      ['ROAD', false],
      ['AIR', false],
    ]);
    expect((await ops.get('/settings/charge-types')).body).toHaveLength(9);
  });

  it('lets admins, not operations, change settings', async () => {
    const company = (await admin.get('/settings/company')).body;
    const body = { ...company, legalName: 'Naad Logistics LLP', bankIfsc: 'sbin0000463' };
    expect((await ops.put('/settings/company', body)).status).toBe(403);
    const res = await admin.put('/settings/company', body);
    expect(res.status).toBe(200);
    expect(res.body.bankIfsc).toBe('SBIN0000463');
    expect((await prisma.tenant.findFirst({ where: { slug: 'naad' } }))?.name).toBe(
      'Naad Logistics LLP',
    );
  });

  it('refuses a numbering format without {SEQ}', async () => {
    const company = (await admin.get('/settings/company')).body;
    const res = await admin.put('/settings/company', { ...company, numberTemplate: '{TENANT}' });
    expect(res.status).toBe(400);
  });

  it("checks a branch GSTIN against the branch's state", async () => {
    const res = await admin.post('/branches', {
      code: 'BOM',
      name: 'Mumbai',
      city: 'Mumbai',
      stateCode: '27',
      gstin: NAAD_GSTIN,
    });
    expect(res.status).toBe(400);
  });
});

describe('creating a rail bilty', () => {
  it('takes the rate from the master, works out GST and issues the first number', async () => {
    // Even if the browser sends a rate, the master rate (₹25/kg) is used for rail.
    const res = await ops.post('/bilties', railBilty({ ratePerKgPaise: 100 }));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      number: 'NL/RJT/RAIL/26-27/0001',
      status: 'LR_GENERATED',
      originCity: 'Rajkot',
      destinationCity: 'Kolkata',
      ratePerKgPaise: 2500,
      billTo: 'CONSIGNOR',
      branch: { code: 'RJT', gstin: NAAD_GSTIN, stateCode: '24' },
      totals: {
        // 12.5 kg → 13 kg × ₹25 = ₹325; consignor registered in Gujarat → CGST + SGST 2.5% each
        freightPaise: 32500,
        taxType: 'CGST_SGST',
        cgstPaise: 813,
        sgstPaise: 813,
        grandTotalPaise: 34126,
      },
    });
    expect(res.body.warnings[0]).toMatch(/Train/);
  });

  it('numbers each branch + mode series separately and restarts each financial year', async () => {
    const numbers = [];
    numbers.push((await ops.post('/bilties', railBilty())).body.number);
    numbers.push((await ops.post('/bilties', railBilty())).body.number);
    numbers.push((await ops.post('/bilties', railBilty({ biltyDate: '2027-04-01' }))).body.number);

    // Road is off by default; switch it on, then road gets its own series.
    const offRoad = await ops.post(
      '/bilties',
      railBilty({
        mode: 'ROAD',
        originCity: 'Rajkot',
        destinationCity: 'Ahmedabad',
        ratePerKgPaise: 500,
      }),
    );
    expect(offRoad.status).toBe(400);
    await admin.put('/settings/modes', {
      mode: 'ROAD',
      enabled: true,
      code: 'ROAD',
      gstRateBps: 500,
      vehicleLabel: 'Truck no.',
    });
    numbers.push(
      (
        await ops.post(
          '/bilties',
          railBilty({
            mode: 'ROAD',
            originStationId: null,
            destinationStationId: null,
            originCity: 'Rajkot',
            destinationCity: 'Ahmedabad',
            ratePerKgPaise: 500,
          }),
        )
      ).body.number,
    );

    expect(numbers).toEqual([
      'NL/RJT/RAIL/26-27/0001',
      'NL/RJT/RAIL/26-27/0002',
      'NL/RJT/RAIL/27-28/0001',
      'NL/RJT/ROAD/26-27/0001',
    ]);
  });

  it('never gives two bilties saved at the same moment the same number', async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, () => ops.post('/bilties', railBilty())),
    );
    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201, 201]);
    const seqs = results.map((r) => Number(r.body.number.split('/').at(-1))).sort((a, b) => a - b);
    expect(seqs).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('charges IGST when a registered consignee in another state pays (To Pay)', async () => {
    const res = await ops.post(
      '/bilties',
      railBilty({
        paymentType: 'TO_PAY',
        consignee: { name: 'Punjab Steel', gstin: PUNJAB_GSTIN },
      }),
    );
    expect(res.body).toMatchObject({
      billTo: 'CONSIGNEE',
      totals: { taxType: 'IGST', placeOfSupply: '03', igstPaise: 1625 },
    });
  });

  it('charges CGST + SGST to an unregistered party in another state (goods handed over in Gujarat)', async () => {
    const res = await ops.post('/bilties', railBilty({ paymentType: 'TO_PAY' }));
    expect(res.body.totals).toMatchObject({ taxType: 'CGST_SGST', placeOfSupply: '24' });
  });

  it('adds extra charges into the GST taxable value', async () => {
    const hamali = (await ops.get('/settings/charge-types')).body.find(
      (c: { name: string }) => c.name === 'Hamali',
    );
    const res = await ops.post(
      '/bilties',
      railBilty({
        charges: [
          { chargeTypeId: hamali.id, name: 'Hamali', amountPaise: 10000 },
          { name: 'Docket charge', amountPaise: 5000, note: 'urgent' },
        ],
        advancePaise: 20000,
      }),
    );
    expect(res.body.totals).toMatchObject({
      chargesTotalPaise: 15000,
      subtotalPaise: 47500,
      cgstPaise: 1188,
      sgstPaise: 1188,
      grandTotalPaise: 49876,
      balancePaise: 29876,
    });
    expect(res.body.charges.map((c: { name: string }) => c.name)).toEqual([
      'Hamali',
      'Docket charge',
    ]);
  });

  it('allows a fixed amount, and requires it when the route has no rate', async () => {
    const shm = (
      await admin.post('/stations', { code: 'SHM', name: 'Shalimar', cityName: 'Kolkata' })
    ).body.id;
    const perKg = await ops.post('/bilties', railBilty({ destinationStationId: shm }));
    expect(perKg.status).toBe(400);
    expect(perKg.body.message).toMatch(/No rate in the rate master for RJT → SHM/);

    const fixed = await ops.post(
      '/bilties',
      railBilty({ destinationStationId: shm, rateBasis: 'FIXED', fixedAmountPaise: 400000 }),
    );
    expect(fixed.status).toBe(201);
    expect(fixed.body).toMatchObject({ rateBasis: 'FIXED', ratePerKgPaise: null });
    expect(fixed.body.totals.freightPaise).toBe(400000);
  });

  it('saves parties to the address book once, matching by GSTIN', async () => {
    await ops.post('/bilties', railBilty());
    await ops.post(
      '/bilties',
      railBilty({ consignor: { name: 'Shree Traders Pvt', gstin: NAAD_GSTIN } }),
    );
    const parties = (await ops.get('/parties?search=Shree')).body;
    expect(parties).toHaveLength(1);
  });

  it('only bills TBB to credit customers', async () => {
    const tbb = railBilty({ paymentType: 'TBB', billTo: 'CONSIGNOR' });
    const refused = await ops.post('/bilties', tbb);
    expect(refused.status).toBe(400);
    expect(refused.body.message).toMatch(/not set up as a credit/);
    // A refused bilty saves nothing, not even its parties.
    expect((await ops.get('/parties')).body).toEqual([]);

    await ops.post('/bilties', railBilty()); // saves Shree Traders to the address book
    const party = (await ops.get('/parties')).body.find(
      (p: { name: string }) => p.name === 'Shree Traders',
    );
    await ops.put(`/parties/${party.id}`, {
      ...party,
      isCreditCustomer: true,
      creditCycle: 'MONTHLY',
    });
    const ok = await ops.post('/bilties', {
      ...tbb,
      consignor: { ...tbb.consignor, partyId: party.id },
    });
    expect(ok.status).toBe(201);
    expect(ok.body.paymentType).toBe('TBB');
  });

  it('warns about a missing e-way bill above the threshold', async () => {
    const res = await ops.post('/bilties', railBilty({ declaredValuePaise: 75_000_00 }));
    expect(res.body.warnings.some((w: string) => w.includes('e-way bill'))).toBe(true);
  });

  it('rejects an advance larger than the total', async () => {
    const res = await ops.post('/bilties', railBilty({ advancePaise: 99_999_00 }));
    expect(res.status).toBe(400);
  });
});

describe('editing and cancelling', () => {
  it('recalculates on edit and keeps the number', async () => {
    const created = (await ops.post('/bilties', railBilty())).body;
    const res = await ops.put(
      `/bilties/${created.id}`,
      railBilty({ vehicleNumber: '22957', actualWeightGrams: 20000, chargeableWeightGrams: 20000 }),
    );
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ number: created.number, vehicleNumber: '22957' });
    expect(res.body.totals.freightPaise).toBe(50000);
    expect(res.body.warnings).toEqual([]);
    expect(await prisma.auditLog.count({ where: { action: 'bilty.updated' } })).toBe(1);
  });

  it('refuses to change what decides the number', async () => {
    const created = (await ops.post('/bilties', railBilty())).body;
    const res = await ops.put(`/bilties/${created.id}`, railBilty({ biltyDate: '2027-05-01' }));
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Cancel this bilty/);
  });

  it('lets admins cancel with a reason, after which it cannot be edited', async () => {
    const created = (await ops.post('/bilties', railBilty())).body;
    expect(
      (await ops.post(`/bilties/${created.id}/cancel`, { reason: 'Customer cancelled' })).status,
    ).toBe(403);
    expect((await admin.post(`/bilties/${created.id}/cancel`, { reason: '' })).status).toBe(400);

    const res = await admin.post(`/bilties/${created.id}/cancel`, { reason: 'Customer cancelled' });
    expect(res.body).toMatchObject({ status: 'CANCELLED', cancelReason: 'Customer cancelled' });
    expect((await ops.put(`/bilties/${created.id}`, railBilty())).status).toBe(400);
    expect((await admin.post(`/bilties/${created.id}/cancel`, { reason: 'again' })).status).toBe(
      400,
    );
  });
});

describe('separation between companies', () => {
  it("never shows or uses another company's bilties, branches or charge types", async () => {
    const created = (await ops.post('/bilties', railBilty())).body;
    expect((await other.get(`/bilties/${created.id}`)).status).toBe(404);
    expect((await other.get('/bilties')).body).toEqual([]);
    expect((await other.post('/bilties', railBilty())).status).toBe(404);

    const theirCharge = (await other.get('/settings/charge-types')).body[0];
    const res = await ops.post(
      '/bilties',
      railBilty({ charges: [{ chargeTypeId: theirCharge.id, name: 'X', amountPaise: 100 }] }),
    );
    expect(res.status).toBe(404);
  });

  it('lists and searches bilties', async () => {
    await ops.post('/bilties', railBilty());
    await ops.post(
      '/bilties',
      railBilty({ consignee: { name: 'Bengal Steel', mobile: '9830011111' } }),
    );
    expect((await ops.get('/bilties')).body).toHaveLength(2);
    const found = (await ops.get('/bilties?search=bengal')).body;
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      originCode: 'RJT',
      destinationCode: 'HWH',
      grandTotalPaise: 34126,
    });
  });
});
