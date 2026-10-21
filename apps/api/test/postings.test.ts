import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Client;
let branchId: string;
let st: Record<string, string>;
let customer: { id: string; name: string };
let agentId: string;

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
  customer = (await admin.post('/parties', { name: 'Big Buyer' })).body;
  agentId = (
    await admin.post('/agents', { name: 'HWH Agent', phone: '9999999999', stationIds: [st.HWH] })
  ).body.id;
});

const booking = (extra: Record<string, unknown> = {}) => ({
  branchId,
  mode: 'RAIL',
  biltyDate: '2026-10-22',
  originStationId: st.RJT,
  destinationStationId: st.HWH,
  consignor: { partyId: customer.id, name: customer.name },
  consignee: { name: 'Receiver' },
  packages: 1,
  actualWeightGrams: 5000,
  chargeableWeightGrams: 5000,
  rateBasis: 'FIXED',
  fixedAmountPaise: 100_000,
  paymentType: 'PAID',
  deliveryType: 'STATION',
  riskType: 'OWNER',
  ...extra,
});

async function balances() {
  const rows = (await admin.get('/accounts/ledgers')).body as {
    name: string;
    balancePaise: number;
  }[];
  return Object.fromEntries(rows.map((r) => [r.name, r.balancePaise]));
}
async function balanced() {
  const tb = (await admin.get('/accounts/trial-balance?asOn=2026-12-31')).body;
  expect(tb.debitPaise).toBe(tb.creditPaise);
}

describe('vouchers from operations', () => {
  it('posts a bilty as a sale, receipts against it, and follows edits and cancellations', async () => {
    const b = (await admin.post('/bilties', booking())).body;
    const day = (await admin.get('/accounts/vouchers?from=2026-10-22&to=2026-10-22')).body;
    expect(day).toHaveLength(1);
    expect(day[0]).toMatchObject({
      type: 'SALES',
      source: 'AUTO',
      sourceType: 'BILTY',
      sourceId: b.id,
    });
    let bal = await balances();
    expect(bal['Big Buyer']).toBe(105_000);
    expect(bal['Freight income']).toBe(-100_000);
    expect(bal['Output CGST']).toBe(-2_500);
    expect(bal['Output SGST']).toBe(-2_500);
    // Made by an operation: not reversed by hand.
    expect(
      (await admin.post(`/accounts/vouchers/${day[0].id}/reverse`, { reason: 'No' })).status,
    ).toBe(400);

    // Paid in cash at the office.
    const paid = (
      await admin.post(`/bilties/${b.id}/collections`, {
        amountPaise: 105_000,
        mode: 'CASH',
        collectedBy: 'OFFICE',
        receivedOn: '2026-10-22',
      })
    ).body;
    bal = await balances();
    expect(bal.Cash).toBe(105_000);
    expect(bal['Big Buyer']).toBe(0);
    await admin.post(`/collections/${paid.id}/cancel`, { reason: 'Entered twice' });
    bal = await balances();
    expect(bal.Cash).toBe(0);
    expect(bal['Big Buyer']).toBe(105_000);

    // An edit reposts the sale at the new amount; a cancel takes it back out.
    const edited = await admin.put(`/bilties/${b.id}`, booking({ fixedAmountPaise: 200_000 }));
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    expect((await balances())['Freight income']).toBe(-200_000);
    await admin.post(`/bilties/${b.id}/cancel`, { reason: 'Customer cancelled' });
    bal = await balances();
    expect(bal['Freight income']).toBe(0);
    expect(bal['Big Buyer']).toBe(0);
    await balanced();
  });

  it('posts agent collections, remittances, notes and loading charges', async () => {
    // To Pay: the consignee owes it (booking saves them as a customer).
    const b = (
      await admin.post(
        '/bilties',
        booking({
          paymentType: 'TO_PAY',
          consignor: { name: 'Sender' },
          consignee: { name: 'Receiver' },
        }),
      )
    ).body;
    expect((await balances()).Receiver).toBe(105_000);

    // The agent collects ₹1,050 and keeps ₹15: they owe ₹1,035.
    const c = (
      await admin.post(`/bilties/${b.id}/collections`, {
        amountPaise: 105_000,
        mode: 'CASH',
        collectedBy: 'AGENT',
        agentId,
        serviceChargePaise: 1_500,
        receivedOn: '2026-10-23',
      })
    ).body;
    let bal = await balances();
    expect(bal['HWH Agent (agent)']).toBe(103_500);
    expect(bal['Agent service charges']).toBe(1_500);
    expect(bal.Receiver).toBe(0);

    // The agent sends it by UPI: into the bank.
    const r = await admin.post('/remittances', {
      agentId,
      collectionIds: [c.id],
      amountPaise: 103_500,
      mode: 'UPI',
      receivedOn: '2026-10-24',
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    bal = await balances();
    expect(bal['HWH Agent (agent)']).toBe(0);
    expect(bal['Bank account']).toBe(103_500);

    // A ₹100 credit note: freight and GST back, owed to the consignee.
    await admin.post('/notes', {
      biltyId: b.id,
      kind: 'CREDIT',
      noteDate: '2026-10-24',
      taxablePaise: 10_000,
      reason: 'Rate agreed lower',
    });
    bal = await balances();
    expect(bal['Freight income']).toBe(-90_000);
    expect(bal.Receiver).toBe(-10_500);

    // Loading charges: an expense owed to the loading agent, cleared by paying them.
    const load = (await admin.post('/loads', { branchId, originStationId: st.RJT })).body;
    const charge = await admin.post('/loading-charges', {
      agentId,
      loadId: load.id,
      type: 'Labour / hamali',
      amountPaise: 50_000,
      chargedOn: '2026-10-24',
    });
    expect(charge.status, JSON.stringify(charge.body)).toBe(201);
    expect((await balances())['Loading charges']).toBe(50_000);
    await admin.post('/loading-payments', {
      agentId,
      amountPaise: 50_000,
      paidOn: '2026-10-25',
      mode: 'CASH',
    });
    bal = await balances();
    expect(bal['HWH Agent (agent)']).toBe(0);
    expect(bal.Cash).toBe(-50_000);
    await balanced();
  });

  it('puts freight and GST in the ledger of the party who pays', async () => {
    const sender = (await admin.post('/parties', { name: 'Sender Co' })).body;
    const receiver = (
      await admin.post('/parties', {
        name: 'Receiver Co',
        isCreditCustomer: true,
        creditCycle: 'MONTHLY',
      })
    ).body;
    const parties = {
      consignor: { partyId: sender.id, name: sender.name },
      consignee: { partyId: receiver.id, name: receiver.name },
    };
    // Paid: the consignor pays ₹1,050.
    await admin.post('/bilties', booking({ ...parties, paymentType: 'PAID' }));
    let bal = await balances();
    expect(bal['Sender Co']).toBe(105_000);
    expect(bal['Receiver Co']).toBeUndefined();

    // To Pay: the consignee pays ₹2,100.
    const toPay = (
      await admin.post(
        '/bilties',
        booking({ ...parties, paymentType: 'TO_PAY', fixedAmountPaise: 200_000 }),
      )
    ).body;
    bal = await balances();
    expect(bal['Sender Co']).toBe(105_000);
    expect(bal['Receiver Co']).toBe(210_000);

    // TBB billed to the consignee: theirs too.
    await admin.post(
      '/bilties',
      booking({ ...parties, paymentType: 'TBB', billTo: 'CONSIGNEE', fixedAmountPaise: 300_000 }),
    );
    bal = await balances();
    expect(bal['Sender Co']).toBe(105_000);
    expect(bal['Receiver Co']).toBe(210_000 + 315_000);

    // The To Pay money collected clears the consignee's ledger, not the consignor's.
    await admin.post(`/bilties/${toPay.id}/collections`, {
      amountPaise: 210_000,
      mode: 'CASH',
      collectedBy: 'OFFICE',
      receivedOn: '2026-10-22',
    });
    bal = await balances();
    expect(bal['Receiver Co']).toBe(315_000);
    expect(bal['Sender Co']).toBe(105_000);

    // The statement shows each bilty against freight and GST.
    const receiverLedger = (await admin.get('/accounts/ledgers')).body.find(
      (l: { name: string }) => l.name === 'Receiver Co',
    );
    const stmt = (
      await admin.get(
        `/accounts/ledgers/${receiverLedger.id}/statement?from=2026-10-01&to=2026-10-31`,
      )
    ).body;
    expect(stmt.rows.map((r: { type: string }) => r.type)).toEqual(['SALES', 'SALES', 'RECEIPT']);
    expect(stmt.rows[0].against).toContain('Freight income');
    await balanced();
  });

  it('brings in past records once, and again after the books are wiped', async () => {
    await admin.post('/bilties', booking());
    await admin.post('/bilties', booking({ advancePaise: 20_000 }));
    const before = await balances();
    expect(before.Cash).toBe(20_000);

    // Nothing new to post: it is all there already.
    expect((await admin.post('/accounts/sync')).body).toMatchObject({ posted: 0 });

    // As if the records came before the accounts book.
    await prisma.voucherLine.deleteMany();
    await prisma.voucher.deleteMany();
    const run = (await admin.post('/accounts/sync')).body;
    expect(run.posted).toBe(3); // two sales and one advance
    expect(await balances()).toEqual(before);
    expect((await admin.post('/accounts/sync')).body.posted).toBe(0);
    await balanced();
  });
});
