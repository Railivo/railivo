import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Client;
let ops: Client;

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
});

async function ledger(name: string) {
  const all = (await admin.get('/accounts/ledgers')).body as { id: string; name: string }[];
  return all.find((l) => l.name === name) as { id: string };
}

describe('bank reconciliation, reports and Tally', () => {
  it('reconciles a bank account entry by entry', async () => {
    const bank = (
      await admin.post('/accounts/ledgers', {
        name: 'HDFC & Co current',
        group: 'BANK',
        openingBalancePaise: 1_000_000,
        bankAccountNumber: '50200012345678',
        bankIfsc: 'HDFC0000001',
      })
    ).body;
    const party = (await admin.post('/parties', { name: 'Big Buyer' })).body;
    const receipt = (
      await admin.post('/accounts/vouchers', {
        type: 'RECEIPT',
        date: '2026-10-22',
        narration: 'Payment by cheque',
        reference: 'CHQ 1001',
        lines: [
          { ledgerId: bank.id, debitPaise: 500_000 },
          { ledgerId: `party:${party.id}`, creditPaise: 500_000 },
        ],
      })
    ).body;
    await admin.post('/accounts/vouchers', {
      type: 'EXPENSE',
      date: '2026-10-23',
      narration: 'Rent',
      lines: [
        { ledgerId: (await ledger('Office rent')).id, debitPaise: 200_000 },
        { ledgerId: bank.id, creditPaise: 200_000 },
      ],
    });

    let rec = (await admin.get(`/accounts/ledgers/${bank.id}/reconciliation?asOn=2026-10-31`)).body;
    expect(rec).toMatchObject({ bookBalancePaise: 1_300_000, bankBalancePaise: 1_000_000 });
    expect(rec.uncleared).toHaveLength(2);

    // The cheque shows in the bank on the 24th.
    const line = rec.uncleared.find((l: { voucherId: string }) => l.voucherId === receipt.id);
    expect(
      (await admin.post(`/accounts/lines/${line.lineId}/clear`, { clearedOn: '2026-10-24' }))
        .status,
    ).toBe(204);
    rec = (await admin.get(`/accounts/ledgers/${bank.id}/reconciliation?asOn=2026-10-31`)).body;
    expect(rec.bankBalancePaise).toBe(1_500_000);
    expect(rec.uncleared).toHaveLength(1);
    expect(rec.cleared[0]).toMatchObject({ clearedOn: '2026-10-24' });
    // Not cleared yet on the 23rd.
    expect(
      (await admin.get(`/accounts/ledgers/${bank.id}/reconciliation?asOn=2026-10-23`)).body
        .bankBalancePaise,
    ).toBe(1_000_000);

    // Not before the entry's date; only bank ledgers; only the accounts area.
    const rent = rec.uncleared[0];
    expect(
      (await admin.post(`/accounts/lines/${rent.lineId}/clear`, { clearedOn: '2026-10-20' }))
        .status,
    ).toBe(400);
    const cash = await ledger('Cash');
    expect((await admin.get(`/accounts/ledgers/${cash.id}/reconciliation`)).status).toBe(400);
    expect(
      (await ops.post(`/accounts/lines/${rent.lineId}/clear`, { clearedOn: '2026-10-25' })).status,
    ).toBe(403);

    // Expenses by head.
    const exp = (await admin.get('/accounts/expenses?from=2026-10-01&to=2026-10-31')).body;
    expect(exp.rows).toEqual([
      expect.objectContaining({ name: 'Office rent', amountPaise: 200_000 }),
    ]);
    expect(exp.totalPaise).toBe(200_000);

    // Tally: ledgers with Tally's groups and Dr openings negative; vouchers with debits negative.
    const masters = await admin.get(
      '/accounts/tally/masters?from=2026-10-01&to=2026-10-31&company=Naad Logistics',
    );
    expect(masters.status).toBe(200);
    expect(masters.headers['content-disposition']).toMatch(
      /tally-masters-2026-10-01-to-2026-10-31\.xml/,
    );
    expect(masters.text).toContain('<LEDGER NAME="HDFC &amp; Co current" ACTION="Create">');
    expect(masters.text).toContain('<PARENT>Bank Accounts</PARENT>');
    expect(masters.text).toContain('<OPENINGBALANCE>-10000.00</OPENINGBALANCE>');
    expect(masters.text).toContain('<PARENT>Sundry Debtors</PARENT>');
    expect(masters.text).toContain('<SVCURRENTCOMPANY>Naad Logistics</SVCURRENTCOMPANY>');
    const vouchers = (await admin.get('/accounts/tally/vouchers?from=2026-10-01&to=2026-10-31'))
      .text;
    expect(vouchers).toContain('<VOUCHERTYPENAME>Receipt</VOUCHERTYPENAME>');
    expect(vouchers).toContain('<DATE>20261022</DATE>');
    expect(vouchers).toMatch(
      /<LEDGERNAME>HDFC &amp; Co current<\/LEDGERNAME>\s*<ISDEEMEDPOSITIVE>Yes<\/ISDEEMEDPOSITIVE>\s*<AMOUNT>-5000\.00<\/AMOUNT>/,
    );
    expect(vouchers).toMatch(
      /<LEDGERNAME>Big Buyer<\/LEDGERNAME>\s*<ISDEEMEDPOSITIVE>No<\/ISDEEMEDPOSITIVE>\s*<AMOUNT>5000\.00<\/AMOUNT>/,
    );
    expect(vouchers).toContain('<VOUCHERTYPENAME>Payment</VOUCHERTYPENAME>');
    expect((await admin.get('/accounts/tally/other')).status).toBe(404);
  });

  it('lists TDS customers deducted', async () => {
    const branchId = (
      await admin.post('/branches', {
        code: 'RJT',
        name: 'Rajkot',
        city: 'Rajkot',
        stateCode: '24',
      })
    ).body.id;
    const st: Record<string, string> = {};
    for (const code of ['RJT', 'HWH'])
      st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
    const b = (
      await admin.post('/bilties', {
        branchId,
        mode: 'RAIL',
        biltyDate: '2026-10-22',
        originStationId: st.RJT,
        destinationStationId: st.HWH,
        consignor: { name: 'Big Buyer' },
        consignee: { name: 'Receiver' },
        packages: 1,
        actualWeightGrams: 5000,
        chargeableWeightGrams: 5000,
        rateBasis: 'FIXED',
        fixedAmountPaise: 100_000,
        paymentType: 'PAID',
        deliveryType: 'STATION',
        riskType: 'OWNER',
      })
    ).body;
    await admin.post(`/bilties/${b.id}/collections`, {
      amountPaise: 103_000,
      tdsPaise: 2_000,
      mode: 'BANK_TRANSFER',
      collectedBy: 'OFFICE',
      receivedOn: '2026-10-25',
    });
    const tds = (await admin.get('/accounts/tds?from=2026-10-01&to=2026-10-31')).body;
    expect(tds.rows).toEqual([
      expect.objectContaining({
        biltyNumber: b.number,
        customer: 'Big Buyer',
        gstin: null,
        amountPaise: 103_000,
        tdsPaise: 2_000,
      }),
    ]);
    expect(tds.tdsPaise).toBe(2_000);
    // The same TDS is in the books.
    const ledgers = (await admin.get('/accounts/ledgers')).body as {
      name: string;
      balancePaise: number;
    }[];
    expect(ledgers.find((l) => l.name === 'TDS receivable')?.balancePaise).toBe(2_000);
  });
});
