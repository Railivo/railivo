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
let customer: { id: string; name: string };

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
  customer = (
    await admin.post('/parties', {
      name: 'Big Buyer',
      isCreditCustomer: true,
      creditCycle: 'MONTHLY',
    })
  ).body;
});

const booking = (date: string) => ({
  branchId,
  mode: 'RAIL',
  biltyDate: date,
  originStationId: st.RJT,
  destinationStationId: st.HWH,
  consignor: { partyId: customer.id, name: customer.name },
  consignee: { name: 'Receiver' },
  packages: 1,
  actualWeightGrams: 5000,
  chargeableWeightGrams: 5000,
  rateBasis: 'FIXED',
  fixedAmountPaise: 100_000,
  paymentType: 'TBB',
  billTo: 'CONSIGNOR',
  deliveryType: 'STATION',
  riskType: 'OWNER',
});

const note = (biltyId: string, kind: 'CREDIT' | 'DEBIT', taxablePaise: number, as = admin) =>
  as.post('/notes', {
    biltyId,
    kind,
    noteDate: '2026-11-03',
    taxablePaise,
    reason: 'Rate agreed lower',
  });

describe('credit and debit notes', () => {
  it('move what is owed on a bilty and its bill, with GST like the bilty', async () => {
    const b = (await ops.post('/bilties', booking('2026-10-02'))).body; // ₹1,050 with 5% GST
    const inv = (
      await admin.post('/invoices', {
        branchId,
        partyId: customer.id,
        invoiceDate: '2026-11-01',
        periodFrom: '2026-10-01',
        periodTo: '2026-10-31',
        biltyIds: [b.id],
      })
    ).body;

    // Credit note: ₹200 + ₹10 GST off.
    const cn = await note(b.id, 'CREDIT', 20_000);
    expect(cn.status, JSON.stringify(cn.body)).toBe(201);
    expect(cn.body).toMatchObject({
      number: 'NL/RJT/CN/26-27/0001',
      cgstPaise: 500,
      sgstPaise: 500,
      totalPaise: 21_000,
      invoice: { id: inv.id },
      party: { name: customer.name },
    });
    const after = (await admin.get(`/bilties/${b.id}`)).body;
    expect(after.totals.balancePaise).toBe(105_000); // the bilty as issued
    expect(after).toMatchObject({ notesPaise: -21_000, outstandingPaise: 84_000 });
    expect((await admin.get(`/invoices/${inv.id}`)).body.totals).toMatchObject({
      billedPaise: 105_000,
      notesPaise: -21_000,
      duePaise: 84_000,
      receivedPaise: 0,
    });

    // Paying what is left closes the bill.
    await admin.post(`/invoices/${inv.id}/payments`, {
      amountPaise: 84_000,
      mode: 'UPI',
      receivedOn: '2026-11-04',
    });
    expect((await admin.get(`/invoices/${inv.id}`)).body).toMatchObject({
      status: 'PAID',
      totals: { receivedPaise: 84_000, duePaise: 0 },
    });

    // A debit note opens it again; its own number series.
    const dn = await note(b.id, 'DEBIT', 10_000);
    expect(dn.body).toMatchObject({ number: 'NL/RJT/DN/26-27/0001', totalPaise: 10_500 });
    expect((await admin.get(`/invoices/${inv.id}`)).body).toMatchObject({
      status: 'PART_PAID',
      totals: { duePaise: 10_500 },
    });

    // Not more credit than the bilty (₹1,050 − ₹210 + ₹105 = ₹945 left to credit).
    expect((await note(b.id, 'CREDIT', 90_001)).status).toBe(400);
    // The bilty's numbers are fixed while it has notes.
    expect((await ops.put(`/bilties/${b.id}`, booking('2026-10-02'))).status).toBe(400);
    expect((await admin.post(`/bilties/${b.id}/cancel`, { reason: 'Wrong' })).status).toBe(400);

    // Only full money access cancels a note; that undoes it.
    expect((await ops.post(`/notes/${dn.body.id}/cancel`, { reason: 'Typed twice' })).status).toBe(
      403,
    );
    const undone = await admin.post(`/notes/${dn.body.id}/cancel`, { reason: 'Typed twice' });
    expect(undone.body.cancelledAt).not.toBeNull();
    expect((await admin.get(`/invoices/${inv.id}`)).body.status).toBe('PAID');
    expect((await admin.get(`/bilties/${b.id}`)).body.notesPaise).toBe(-21_000);

    const list = await admin.get(`/notes?biltyId=${b.id}`);
    expect(
      list.body.map((n: { number: string; cancelled: boolean }) => [n.number, n.cancelled]),
    ).toEqual([
      ['NL/RJT/DN/26-27/0001', true],
      ['NL/RJT/CN/26-27/0001', false],
    ]);
  });

  it('lowers the To Pay amount the agent collects', async () => {
    const b = (
      await ops.post('/bilties', {
        ...booking('2026-10-02'),
        paymentType: 'TO_PAY',
        billTo: undefined,
        consignee: { partyId: customer.id, name: customer.name },
      })
    ).body;
    expect((await note(b.id, 'CREDIT', 50_000, ops)).status).toBe(201);
    expect((await admin.get(`/bilties/${b.id}`)).body.outstandingPaise).toBe(52_500);
  });
});
