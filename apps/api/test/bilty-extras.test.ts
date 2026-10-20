import type { NestExpressApplication } from '@nestjs/platform-express';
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
  for (const code of ['RJT', 'HWH'])
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
  // ₹12.345/kg makes totals with paise.
  await admin.post('/rates', {
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    ratePerKgPaise: 1235,
  });
});

function bilty(extra: Record<string, unknown> = {}, date = '2026-10-21') {
  return admin.post('/bilties', {
    branchId,
    mode: 'RAIL',
    biltyDate: date,
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    consignor: { name: 'Sender' },
    consignee: { name: 'Receiver' },
    packages: 3,
    actualWeightGrams: 10_000,
    chargeableWeightGrams: 10_000,
    rateBasis: 'PER_KG',
    paymentType: 'PAID',
    deliveryType: 'STATION',
    riskType: 'OWNER',
    ...extra,
  });
}

describe('bilty extras', () => {
  it('keeps goods lines with HSN codes and hides amounts when asked', async () => {
    const res = await bilty({
      hideAmounts: true,
      goods: [
        { description: 'Hardware', packing: 'Box', packages: 2, hsnCode: '7318' },
        { description: 'Paint', packages: 1, weightGrams: 2500 },
      ],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.hideAmounts).toBe(true);
    expect(res.body.goods).toEqual([
      { description: 'Hardware', packing: 'Box', packages: 2, weightGrams: null, hsnCode: '7318' },
      { description: 'Paint', packing: null, packages: 1, weightGrams: 2500, hsnCode: null },
    ]);
    const bad = await bilty({ goods: [{ description: 'Hardware', packages: 5 }] });
    expect(bad.status).toBe(400);
    expect(bad.body.issues[0].path).toBe('goods');

    // Editing replaces the lines.
    const edited = await admin.put(`/bilties/${res.body.id}`, {
      branchId,
      mode: 'RAIL',
      biltyDate: '2026-10-21',
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      consignor: { name: 'Sender' },
      consignee: { name: 'Receiver' },
      packages: 3,
      actualWeightGrams: 10_000,
      chargeableWeightGrams: 10_000,
      rateBasis: 'PER_KG',
      paymentType: 'PAID',
      deliveryType: 'STATION',
      riskType: 'OWNER',
      goods: [{ description: 'Mixed hardware', packages: 3 }],
    });
    expect(edited.body.goods.map((g: { description: string }) => g.description)).toEqual([
      'Mixed hardware',
    ]);
    expect(edited.body.hideAmounts).toBe(false);
  });

  it('rounds totals to the rupee when the company turns it on', async () => {
    const plain = (await bilty()).body;
    // ₹123.50 freight + 5% GST = ₹129.68
    expect(plain.totals).toMatchObject({ roundOffPaise: 0, grandTotalPaise: 12_968 });

    const company = (await admin.get('/settings/company')).body;
    const saved = await admin.put('/settings/company', {
      ...company,
      roundOffTotals: true,
      hideAmountsOnCopies: ['Consignee'],
    });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body).toMatchObject({ roundOffTotals: true, hideAmountsOnCopies: ['Consignee'] });

    const rounded = (await bilty()).body;
    expect(rounded.totals).toMatchObject({
      roundOffPaise: 32,
      grandTotalPaise: 13_000,
      balancePaise: 13_000,
    });
    // An issued bilty keeps its numbers.
    expect((await admin.get(`/bilties/${plain.id}`)).body.totals.grandTotalPaise).toBe(12_968);
  });

  it('records TDS deducted by the customer against what is due', async () => {
    const b = (await bilty({ paymentType: 'TO_PAY' })).body;
    const due = b.totals.balancePaise; // 12_968
    const pay = (d: Record<string, unknown>) =>
      admin.post(`/bilties/${b.id}/collections`, {
        mode: 'UPI',
        collectedBy: 'OFFICE',
        receivedOn: '2026-10-21',
        ...d,
      });
    expect((await pay({ amountPaise: due, tdsPaise: 200 })).status).toBe(400);
    const ok = await pay({ amountPaise: due - 247, tdsPaise: 247 });
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    const after = (await admin.get(`/bilties/${b.id}`)).body;
    expect(after.outstandingPaise).toBe(0);
    const [c] = (await admin.get(`/bilties/${b.id}/collections`)).body;
    expect(c.tdsPaise).toBe(247);
    // Every payment gets a numbered money receipt.
    expect(c.receiptNumber).toBe('NL/RJT/RCPT/26-27/0001');
    expect((await admin.get(`/collections/${c.id}`)).body.receiptNumber).toBe(c.receiptNumber);
    // Agents don't record TDS.
    const other = (await bilty({ paymentType: 'TO_PAY' })).body;
    expect(
      (
        await admin.post(`/bilties/${other.id}/collections`, {
          amountPaise: 100,
          tdsPaise: 10,
          mode: 'CASH',
          collectedBy: 'AGENT',
          receivedOn: '2026-10-21',
        })
      ).status,
    ).toBe(400);
    // Cancelling the payment makes the whole amount due again.
    await admin.post(`/collections/${c.id}/cancel`, { reason: 'Entered on wrong bilty' });
    expect((await admin.get(`/bilties/${b.id}`)).body.outstandingPaise).toBe(due);
  });

  it('lists bilties and loads by financial year', async () => {
    await bilty({}, '2026-03-30');
    await bilty({}, '2026-04-02');
    await bilty({}, '2026-10-21');
    expect((await admin.get('/bilties?fy=25-26')).body).toHaveLength(1);
    expect((await admin.get('/bilties?fy=26-27')).body).toHaveLength(2);
    expect((await admin.get('/bilties')).body).toHaveLength(3);
    await admin.post('/loads', { branchId, originStationId: st.RJT, departureDate: '2026-03-30' });
    expect((await admin.get('/loads?fy=26-27')).body).toHaveLength(0);
    expect((await admin.get('/loads?fy=25-26')).body).toHaveLength(1);
  });
});
