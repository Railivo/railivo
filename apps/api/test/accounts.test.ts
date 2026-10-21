import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Client;
let ops: Client;
let other: Client;

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  const naad = await prisma.tenant.create({ data: { slug: 'naad', name: 'Naad Logistics' } });
  const partner = await prisma.tenant.create({ data: { slug: 'partner', name: 'Partner' } });
  admin = await loginAs(app, prisma, naad, ['ADMIN']);
  ops = await loginAs(app, prisma, naad, ['OPS']);
  other = await loginAs(app, prisma, partner, ['ADMIN']);
});

const byName = async (name: string) =>
  (
    (await admin.get('/accounts/ledgers')).body as {
      id: string;
      name: string;
      balancePaise: number;
    }[]
  ).find((l) => l.name === name) as { id: string; name: string; balancePaise: number };

describe('accounts book', () => {
  it('keeps balanced books: receipts, expenses, contra, statement and trial balance', async () => {
    // Only the accounts area sees the books.
    expect((await ops.get('/accounts/ledgers')).status).toBe(403);
    const names = (await admin.get('/accounts/ledgers')).body.map((l: { name: string }) => l.name);
    expect(names).toEqual(
      expect.arrayContaining(['Cash', 'Freight income', 'Output CGST', 'Office rent']),
    );

    // A bank account and the capital that funded it, as opening balances.
    const bank = (
      await admin.post('/accounts/ledgers', {
        name: 'HDFC current',
        group: 'BANK',
        openingBalancePaise: 5_000_000,
        bankIfsc: 'HDFC0000001',
      })
    ).body;
    expect(bank.balancePaise).toBe(5_000_000);
    const capital = await byName('Capital account');
    await admin.put(`/accounts/ledgers/${capital.id}`, {
      name: 'Capital account',
      group: 'CAPITAL',
      openingBalancePaise: -5_000_000,
    });
    // Customer and supplier ledgers come only from their records.
    expect(
      (await admin.post('/accounts/ledgers', { name: 'Someone', group: 'CUSTOMER' })).status,
    ).toBe(400);

    // A customer pays ₹10,000 into the bank; their ledger is made on first use.
    const party = (await admin.post('/parties', { name: 'Big Buyer' })).body;
    const receipt = await admin.post('/accounts/vouchers', {
      type: 'RECEIPT',
      date: '2026-10-22',
      narration: 'Payment for October',
      reference: 'UTR123',
      lines: [
        { ledgerId: bank.id, debitPaise: 1_000_000 },
        { ledgerId: `party:${party.id}`, creditPaise: 1_000_000 },
      ],
    });
    expect(receipt.status, JSON.stringify(receipt.body)).toBe(201);
    expect(receipt.body).toMatchObject({ number: 'NL/RCV/26-27/0001', totalPaise: 1_000_000 });
    expect((await byName('Big Buyer')).balancePaise).toBe(-1_000_000);

    // Rules of each type, and balance.
    expect(
      (
        await admin.post('/accounts/vouchers', {
          type: 'RECEIPT',
          date: '2026-10-22',
          narration: 'Wrong way round',
          lines: [
            { ledgerId: `party:${party.id}`, debitPaise: 100 },
            { ledgerId: bank.id, creditPaise: 100 },
          ],
        })
      ).body.message,
    ).toMatch(/into cash or a bank/);

    // Rent paid in cash, and cash drawn from the bank.
    const cash = await byName('Cash');
    const rent = await byName('Office rent');
    const expense = (
      await admin.post('/accounts/vouchers', {
        type: 'EXPENSE',
        date: '2026-10-22',
        narration: 'October rent',
        lines: [
          { ledgerId: rent.id, debitPaise: 200_000 },
          { ledgerId: cash.id, creditPaise: 200_000 },
        ],
      })
    ).body;
    await admin.post('/accounts/vouchers', {
      type: 'CONTRA',
      date: '2026-10-22',
      narration: 'Cash withdrawn',
      lines: [
        { ledgerId: cash.id, debitPaise: 500_000 },
        { ledgerId: bank.id, creditPaise: 500_000 },
      ],
    });

    const stmt = (
      await admin.get(`/accounts/ledgers/${bank.id}/statement?from=2026-10-01&to=2026-10-31`)
    ).body;
    expect(stmt).toMatchObject({
      openingPaise: 5_000_000,
      debitPaise: 1_000_000,
      creditPaise: 500_000,
      closingPaise: 5_500_000,
    });
    expect(stmt.rows.map((r: { against: string }) => r.against)).toEqual(['Big Buyer', 'Cash']);

    const tb = (await admin.get('/accounts/trial-balance?asOn=2026-10-31')).body;
    expect(tb.debitPaise).toBe(tb.creditPaise);
    expect(tb.openingDifferencePaise).toBe(0);
    expect(tb.debitPaise).toBe(5_500_000 + 300_000 + 200_000);

    // Reversal: full access only, once, and it undoes the expense.
    expect(
      (await ops.post(`/accounts/vouchers/${expense.id}/reverse`, { reason: 'x' })).status,
    ).toBe(403);
    const rev = await admin.post(`/accounts/vouchers/${expense.id}/reverse`, {
      reason: 'Paid twice',
      date: '2026-10-23',
    });
    expect(rev.status, JSON.stringify(rev.body)).toBe(201);
    expect(rev.body).toMatchObject({ number: 'NL/EXP/26-27/0002', reversalOf: { id: expense.id } });
    expect((await byName('Office rent')).balancePaise).toBe(0);
    expect(
      (await admin.post(`/accounts/vouchers/${expense.id}/reverse`, { reason: 'Again' })).status,
    ).toBe(400);
    expect((await admin.get(`/accounts/vouchers/${expense.id}`)).body.reversedBy.number).toBe(
      'NL/EXP/26-27/0002',
    );

    // The day book lists all five; another company sees none of it.
    const day = (await admin.get('/accounts/vouchers?from=2026-10-22&to=2026-10-23')).body;
    expect(day).toHaveLength(4);
    expect((await other.get(`/accounts/vouchers/${expense.id}`)).status).toBe(404);
    expect((await other.get(`/accounts/ledgers/${bank.id}/statement`)).status).toBe(404);
  });

  it('offers customers, agents and leaseholders as ledgers before they have one', async () => {
    const party = (await admin.post('/parties', { name: 'Ajit' })).body;
    const agent = (
      await admin.post('/agents', { name: 'Ajit', phone: '9999999999', stationIds: [] })
    ).body;
    const options = (await admin.get('/accounts/ledger-options')).body as {
      id: string;
      name: string;
    }[];
    expect(options.map((o) => o.id)).toEqual(
      expect.arrayContaining([`party:${party.id}`, `agent:${agent.id}`]),
    );
    // Same name for a customer and an agent: the agent's ledger is told apart.
    const bank = (await admin.post('/accounts/ledgers', { name: 'SBI', group: 'BANK' })).body;
    const pay = await admin.post('/accounts/vouchers', {
      type: 'PAYMENT',
      date: '2026-10-22',
      narration: 'Agent advance',
      lines: [
        { ledgerId: `agent:${agent.id}`, debitPaise: 50_000 },
        { ledgerId: bank.id, creditPaise: 50_000 },
      ],
    });
    expect(pay.status, JSON.stringify(pay.body)).toBe(201);
    expect(pay.body.lines[0].ledgerName).toBe('Ajit (agent)');
  });
});
