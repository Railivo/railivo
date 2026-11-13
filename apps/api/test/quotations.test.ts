import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Awaited<ReturnType<typeof loginAs>>;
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
  branchId = (
    await admin.post('/branches', { code: 'RJT', name: 'Rajkot', city: 'Rajkot', stateCode: '24' })
  ).body.id;
  st = {};
  for (const code of ['RJT', 'HWH', 'DEE'])
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
  // The rate master says ₹20/kg to Howrah; the customer is quoted ₹16/kg, minimum ₹500.
  await admin.post('/rates', {
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    ratePerKgPaise: 2000,
  });
});

const quote = (extra: Record<string, unknown> = {}) =>
  admin.post('/quotations', {
    branchId,
    mode: 'RAIL',
    customerName: 'New Customer',
    customerMobile: '9876500001',
    quoteDate: '2026-10-21',
    validUntil: '2099-12-31',
    lines: [
      {
        originStationId: st.RJT,
        destinationStationId: st.HWH,
        rateBasis: 'PER_KG',
        ratePerKgPaise: 1600,
        minChargePaise: 50_000,
      },
      {
        originStationId: st.RJT,
        destinationStationId: st.DEE,
        rateBasis: 'FIXED',
        fixedAmountPaise: 300_000,
      },
    ],
    ...extra,
  });

const bilty = (extra: Record<string, unknown>) =>
  admin.post('/bilties', {
    branchId,
    mode: 'RAIL',
    biltyDate: '2026-10-22',
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    consignor: { name: 'New Customer' },
    consignee: { name: 'Receiver' },
    packages: 1,
    actualWeightGrams: 50_000,
    chargeableWeightGrams: 50_000,
    rateBasis: 'PER_KG',
    paymentType: 'PAID',
    deliveryType: 'STATION',
    riskType: 'OWNER',
    ...extra,
  });

describe('quotations', () => {
  it('quotes routes, and a bilty from an accepted quote uses the agreed rate', async () => {
    const made = await quote();
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const q = made.body;
    expect(q).toMatchObject({ number: 'NL/RJT/QTN/26-27/0001', state: 'DRAFT' });
    expect(q.lines[0]).toMatchObject({
      originCity: 'RJT',
      ratePerKgPaise: 1600,
      masterRatePerKgPaise: 2000,
    });

    // Not accepted yet: the quoted rate can't be used.
    expect((await bilty({ quotationLineId: q.lines[0].id })).status).toBe(400);
    await admin.post(`/quotations/${q.id}/status`, { status: 'ACCEPTED' });

    // 50 kg × ₹16 = ₹800 (not the master's ₹1,000).
    const b = await bilty({ quotationLineId: q.lines[0].id });
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    expect(b.body).toMatchObject({
      ratePerKgPaise: 1600,
      quotation: { id: q.id, number: q.number },
    });
    expect(b.body.totals.freightPaise).toBe(80_000);
    expect(b.body.quotation.lineId).toBe(q.lines[0].id);
    // An edit sends the same route back and keeps the agreed rate: 60 kg × ₹16 = ₹960.
    const edited = await admin.put(`/bilties/${b.body.id}`, {
      branchId,
      mode: 'RAIL',
      biltyDate: '2026-10-22',
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      consignor: { name: 'New Customer' },
      consignee: { name: 'Receiver' },
      packages: 1,
      actualWeightGrams: 60_000,
      chargeableWeightGrams: 60_000,
      rateBasis: 'PER_KG',
      paymentType: 'PAID',
      deliveryType: 'STATION',
      riskType: 'OWNER',
      quotationLineId: q.lines[0].id,
    });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    expect(edited.body.totals.freightPaise).toBe(96_000);
    // The route must match the quote, and the rate basis too.
    expect((await bilty({ quotationLineId: q.lines[1].id })).status).toBe(400);
    expect(
      (
        await bilty({
          destinationStationId: st.DEE,
          quotationLineId: q.lines[1].id,
          rateBasis: 'FIXED',
          fixedAmountPaise: 1,
        })
      ).body.totals.freightPaise,
    ).toBe(300_000);
    expect((await admin.get(`/quotations/${q.id}`)).body.biltyCount).toBe(2);

    // Accepted quotations are fixed.
    expect((await admin.put(`/quotations/${q.id}`, { ...q, lines: [] })).status).toBe(400);
  });

  it('expires, checks routes, and can be shared', async () => {
    expect(
      (
        await quote({
          lines: [
            {
              originStationId: st.RJT,
              destinationStationId: st.RJT,
              rateBasis: 'PER_KG',
              ratePerKgPaise: 1,
            },
          ],
        })
      ).status,
    ).toBe(400);
    const old = (await quote({ quoteDate: '2026-01-01', validUntil: '2026-01-31' })).body;
    expect(old.state).toBe('EXPIRED');
    expect((await admin.post(`/quotations/${old.id}/status`, { status: 'ACCEPTED' })).status).toBe(
      400,
    );

    const q = (await quote()).body;
    const link = (await admin.post('/share-links', { kind: 'QUOTATION', id: q.id })).body;
    const seen = await request(app.getHttpServer()).get(`/public/share/${link.token}`);
    expect(seen.body).toMatchObject({ kind: 'QUOTATION', quotation: { number: q.number } });
    expect(
      (await admin.get('/quotations')).body.map((x: { number: string }) => x.number),
    ).toContain(q.number);
  });
});

describe('customer rate cards', () => {
  it('finds the customer’s agreed rate for a route on a date, from accepted quotes only', async () => {
    const party = (await admin.post('/parties', { name: 'Credit Shipper' })).body;
    const other = (await admin.post('/parties', { name: 'Someone Else' })).body;
    const q = (await quote({ partyId: party.id, validUntil: '2026-12-31' })).body;
    const ask = (extra: Record<string, string> = {}) => {
      const query = new URLSearchParams({
        partyId: party.id,
        mode: 'RAIL',
        date: '2026-11-01',
        originStationId: st.RJT as string,
        destinationStationId: st.HWH as string,
        ...extra,
      });
      return admin
        .get(`/quotations/agreed-rate?${query}`)
        .then((r) => ({ ...r, body: r.body.rate }));
    };
    // Not accepted yet: nothing agreed.
    expect((await ask()).body).toBeNull();
    await admin.post(`/quotations/${q.id}/status`, { status: 'ACCEPTED' });

    const found = (await ask()).body;
    expect(found).toMatchObject({
      number: q.number,
      rateBasis: 'PER_KG',
      ratePerKgPaise: 1600,
      minChargePaise: 50_000,
      validUntil: '2026-12-31',
    });
    expect((await ask({ destinationStationId: st.DEE as string })).body).toMatchObject({
      rateBasis: 'FIXED',
      fixedAmountPaise: 300_000,
    });
    // Another customer, another mode, before the quote or after it ends: nothing.
    expect((await ask({ partyId: other.id })).body).toBeNull();
    expect((await ask({ mode: 'ROAD' })).body).toBeNull();
    expect((await ask({ date: '2026-10-01' })).body).toBeNull();
    expect((await ask({ date: '2027-01-02' })).body).toBeNull();

    // The bilty uses it as before.
    const b = await bilty({ quotationLineId: found.lineId, biltyDate: '2026-11-01' });
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    expect(b.body.ratePerKgPaise).toBe(1600);
  });
});
