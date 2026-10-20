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

async function tbb(date: string, fixed: number) {
  const res = await ops.post('/bilties', {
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
    fixedAmountPaise: fixed,
    paymentType: 'TBB',
    billTo: 'CONSIGNOR',
    deliveryType: 'STATION',
    riskType: 'OWNER',
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { id: string; number: string; totals: { balancePaise: number } };
}

describe('bills', () => {
  it('bills a month of TBB bilties, takes payment oldest first and closes the bill', async () => {
    const a = await tbb('2026-10-02', 100_000); // ₹1,050 with GST
    const b = await tbb('2026-10-10', 200_000); // ₹2,100
    await tbb('2026-11-01', 50_000); // outside the period

    const list = await admin.get(
      `/invoices/billable?partyId=${customer.id}&branchId=${branchId}&from=2026-10-01&to=2026-10-31`,
    );
    expect(list.body.map((x: { id: string }) => x.id)).toEqual([a.id, b.id]);

    const made = await admin.post('/invoices', {
      branchId,
      partyId: customer.id,
      invoiceDate: '2026-11-01',
      periodFrom: '2026-10-01',
      periodTo: '2026-10-31',
      dueInDays: 15,
      biltyIds: [a.id, b.id],
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const inv = made.body;
    expect(inv).toMatchObject({
      number: 'NL/RJT/INV/26-27/0001',
      status: 'ISSUED',
      dueDate: '2026-11-16',
      totals: { billedPaise: 315_000, totalTaxPaise: 15_000, duePaise: 315_000 },
    });
    // A bilty goes on one bill only.
    expect(
      (
        await admin.post('/invoices', {
          branchId,
          partyId: customer.id,
          invoiceDate: '2026-11-01',
          periodFrom: '2026-10-01',
          periodTo: '2026-10-31',
          biltyIds: [a.id],
        })
      ).status,
    ).toBe(400);

    // ₹1,500 with ₹30 TDS settles the first bilty and part of the second, under one receipt.
    expect(
      (
        await admin.post(`/invoices/${inv.id}/payments`, {
          amountPaise: 400_000,
          mode: 'UPI',
          receivedOn: '2026-11-05',
        })
      ).status,
    ).toBe(400);
    const paid = await admin.post(`/invoices/${inv.id}/payments`, {
      amountPaise: 150_000,
      tdsPaise: 3_000,
      mode: 'BANK_TRANSFER',
      reference: 'UTR-9',
      receivedOn: '2026-11-05',
    });
    expect(paid.status, JSON.stringify(paid.body)).toBe(201);
    expect(paid.body).toMatchObject({
      status: 'PART_PAID',
      totals: { receivedPaise: 153_000, duePaise: 162_000 },
    });
    expect(paid.body.payments).toEqual([
      expect.objectContaining({
        receiptNumber: 'NL/RJT/RCPT/26-27/0001',
        amountPaise: 150_000,
        tdsPaise: 3_000,
      }),
    ]);
    expect((await admin.get(`/bilties/${a.id}`)).body.outstandingPaise).toBe(0);
    expect((await admin.get(`/bilties/${b.id}`)).body.outstandingPaise).toBe(162_000);

    // Money paid straight on a bilty also counts for the bill.
    await admin.post(`/bilties/${b.id}/collections`, {
      amountPaise: 162_000,
      mode: 'CASH',
      collectedBy: 'OFFICE',
      receivedOn: '2026-11-06',
    });
    expect((await admin.get(`/invoices/${inv.id}`)).body.status).toBe('PAID');

    // Can't cancel once paid; the list shows it settled.
    expect((await admin.post(`/invoices/${inv.id}/cancel`, { reason: 'Mistake' })).status).toBe(
      400,
    );
    const [row] = (await admin.get('/invoices')).body;
    expect(row).toMatchObject({ number: inv.number, status: 'PAID', duePaise: 0, overdue: false });
  });

  it('cancels an unpaid bill and frees its bilties', async () => {
    const a = await tbb('2026-10-02', 100_000);
    const inv = (
      await admin.post('/invoices', {
        branchId,
        partyId: customer.id,
        invoiceDate: '2026-10-31',
        periodFrom: '2026-10-01',
        periodTo: '2026-10-31',
        biltyIds: [a.id],
      })
    ).body;
    expect((await ops.post(`/invoices/${inv.id}/cancel`, { reason: 'Wrong period' })).status).toBe(
      403,
    );
    expect(
      (await admin.post(`/invoices/${inv.id}/cancel`, { reason: 'Wrong period' })).body.status,
    ).toBe('CANCELLED');
    const again = await admin.get(`/invoices/billable?partyId=${customer.id}&branchId=${branchId}`);
    expect(again.body.map((x: { id: string }) => x.id)).toEqual([a.id]);
  });

  it('bills Paid and To Pay bilties for a customer who is not on credit', async () => {
    const walkIn = (await admin.post('/parties', { name: 'Shop Owner' })).body;
    const book = async (paymentType: 'PAID' | 'TO_PAY', role: 'consignor' | 'consignee') => {
      const res = await ops.post('/bilties', {
        branchId,
        mode: 'RAIL',
        biltyDate: '2026-10-05',
        originStationId: st.RJT,
        destinationStationId: st.HWH,
        consignor:
          role === 'consignor' ? { partyId: walkIn.id, name: walkIn.name } : { name: 'Sender' },
        consignee:
          role === 'consignee' ? { partyId: walkIn.id, name: walkIn.name } : { name: 'Receiver' },
        packages: 1,
        actualWeightGrams: 5000,
        chargeableWeightGrams: 5000,
        rateBasis: 'FIXED',
        fixedAmountPaise: 100_000,
        paymentType,
        deliveryType: 'STATION',
        riskType: 'OWNER',
      });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      return res.body as { id: string };
    };
    const paid = await book('PAID', 'consignor');
    const toPay = await book('TO_PAY', 'consignee');
    // To Pay is billed to the consignee, so the customer's own To Pay booking is not theirs to bill.
    const theirsNot = await book('TO_PAY', 'consignor');
    await admin.post(`/bilties/${paid.id}/collections`, {
      amountPaise: 105_000,
      mode: 'CASH',
      collectedBy: 'OFFICE',
      receivedOn: '2026-10-05',
    });

    const list = await admin.get(`/invoices/billable?partyId=${walkIn.id}&branchId=${branchId}`);
    expect(list.body).toEqual([
      expect.objectContaining({ id: paid.id, paymentType: 'PAID', duePaise: 0 }),
      expect.objectContaining({ id: toPay.id, paymentType: 'TO_PAY', duePaise: 105_000 }),
    ]);
    const bill = (ids: string[]) =>
      admin.post('/invoices', {
        branchId,
        partyId: walkIn.id,
        invoiceDate: '2026-10-06',
        periodFrom: '2026-10-05',
        periodTo: '2026-10-05',
        biltyIds: ids,
      });
    expect((await bill([theirsNot.id])).status).toBe(400);

    // One already-paid bilty: an invoice that is settled from the start.
    const one = await bill([paid.id]);
    expect(one.status, JSON.stringify(one.body)).toBe(201);
    expect(one.body).toMatchObject({
      status: 'PAID',
      totals: { grandTotalPaise: 105_000, billedPaise: 0, duePaise: 0 },
    });
    expect(one.body.lines[0].paymentType).toBe('PAID');

    // A To Pay bilty: unpaid until the money comes in at delivery.
    const two = await bill([toPay.id]);
    expect(two.body).toMatchObject({ status: 'ISSUED', totals: { billedPaise: 105_000 } });
    await admin.post(`/bilties/${toPay.id}/collections`, {
      amountPaise: 105_000,
      mode: 'CASH',
      collectedBy: 'OFFICE',
      receivedOn: '2026-10-07',
    });
    expect((await admin.get(`/invoices/${two.body.id}`)).body.status).toBe('PAID');
  });
});
