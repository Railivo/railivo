import type { NestExpressApplication } from '@nestjs/platform-express';
import { REPORTS } from '@railivo/shared';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase, roleIds } from './helpers';

let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Awaited<ReturnType<typeof loginAs>>;
let ops: Awaited<ReturnType<typeof loginAs>>;
let branches: Record<string, string>;
let st: Record<string, string>;
let partyId: string;

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const PASSWORD = 'temporary-123';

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
  branches = {};
  for (const code of ['RJT', 'ADI']) {
    branches[code] = (
      await admin.post('/branches', {
        code,
        name: code,
        city: code,
        stateCode: '24',
        gstin: '24HNBPK4914G2Z4',
      })
    ).body.id;
  }
  st = {};
  for (const code of ['RJT', 'HWH']) {
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
  }
  await admin.post('/rates', {
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    ratePerKgPaise: 2000,
  });
  partyId = (
    await admin.post('/parties', {
      name: 'Credit Customer',
      gstin: '24ABCDE1234F1Z6',
      isCreditCustomer: true,
      creditCycle: 'MONTHLY',
    })
  ).body.id;
});

async function bilty(branch: string, extra: Record<string, unknown> = {}) {
  const res = await ops.post('/bilties', {
    branchId: branches[branch],
    mode: 'RAIL',
    biltyDate: today,
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    consignor: { name: 'Sender', mobile: '9876500001' },
    consignee: { name: 'Receiver', mobile: '9830000001' },
    packages: 2,
    actualWeightGrams: 10000,
    chargeableWeightGrams: 10000,
    rateBasis: 'PER_KG',
    paymentType: 'TO_PAY',
    deliveryType: 'STATION',
    riskType: 'OWNER',
    ...extra,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { id: string; number: string };
}

describe('reports', () => {
  it('adds up the bilty register and GST register from the stored numbers', async () => {
    await bilty('RJT');
    await bilty('RJT', {
      paymentType: 'TBB',
      billTo: 'CONSIGNOR',
      consignor: { partyId, name: 'Credit Customer', gstin: '24ABCDE1234F1Z6' },
    });
    await bilty('ADI', { paymentType: 'PAID' });

    const register = (await ops.get(`/reports/bilty-register?from=${today}&to=${today}`)).body;
    expect(register.rows).toHaveLength(3);
    // 10 kg × ₹20 = ₹200 freight, + 5% GST within Gujarat.
    expect(register.totals).toMatchObject({
      freight: 60000,
      taxable: 60000,
      tax: 3000,
      total: 63000,
      packages: 6,
      weight: 30000,
    });

    const gst = (await ops.get(`/reports/gst-register?from=${today}&to=${today}`)).body;
    expect(gst.rows.map((r: { type: string }) => r.type).sort()).toEqual(['B2B', 'B2C', 'B2C']);
    expect(gst.totals).toMatchObject({ cgst: 1500, sgst: 1500, igst: 0 });

    const byBranch = (
      await ops.get(`/reports/bookings-summary?groupBy=branch&from=${today}&to=${today}`)
    ).body;
    expect(
      byBranch.rows.map((r: { group: string; bilties: number }) => [r.group, r.bilties]),
    ).toEqual([
      ['RJT', 2],
      ['ADI', 1],
    ]);

    const tbb = (await ops.get('/reports/tbb-outstanding')).body;
    expect(tbb.rows).toMatchObject([{ party: 'Credit Customer', b30: 21000, total: 21000 }]);

    const ledger = (
      await ops.get(`/reports/party-ledger?partyId=${partyId}&from=${today}&to=${today}`)
    ).body;
    expect(ledger.rows.at(-1)).toMatchObject({ balance: 21000 });
    expect((await ops.get('/reports/party-ledger')).body.notice).toMatch(/Choose a party/);
  });

  it('runs every report without errors', async () => {
    await bilty('RJT');
    for (const r of REPORTS) {
      const res = await admin.get(`/reports/${r.key}?partyId=${partyId}`);
      expect(res.status, `${r.key}: ${JSON.stringify(res.body)}`).toBe(200);
      expect(res.body.columns.length || res.body.notice, r.key).toBeTruthy();
    }
  });

  it('shows each report only to those allowed to see it', async () => {
    const list = (await ops.get('/reports')).body.map((r: { key: string }) => r.key);
    expect(list).toContain('bilty-register');
    expect(list).not.toContain('margin');
    expect(list).not.toContain('audit-log');
    expect((await ops.get('/reports/audit-log')).status).toBe(403);
    expect((await ops.get('/reports/margin')).status).toBe(403);
    expect((await admin.get('/reports/audit-log')).status).toBe(200);
  });

  it('keeps branch-limited users to their branches', async () => {
    await bilty('RJT');
    await bilty('ADI');
    const roles = await roleIds(admin);
    await admin.post('/users', {
      name: 'R',
      email: 'r@naad.example',
      accessRoleId: roles.OPS,
      branchIds: [branches.RJT],
      password: PASSWORD,
    });
    const token = (
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ tenantSlug: 'naad', email: 'r@naad.example', password: PASSWORD })
    ).body.accessToken;
    const get = (path: string) =>
      request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`);
    expect(
      (await get('/reports/bilty-register')).body.rows.map((r: { branch: string }) => r.branch),
    ).toEqual(['RJT']);
    expect((await get(`/reports/bilty-register?branchId=${branches.ADI}`)).status).toBe(403);
  });

  it('exports to Excel and CSV for those with full access to reports, and audits it', async () => {
    await bilty('RJT');
    expect((await ops.get('/reports/bilty-register/export')).status).toBe(403);

    const csv = await admin.get(
      `/reports/bilty-register/export?format=csv&from=${today}&to=${today}`,
    );
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.headers['content-disposition']).toMatch(/bilty-register_.*\.csv/);
    const lines = csv.text.replace(/^﻿/, '').trim().split('\r\n');
    expect(lines[0]).toContain('Total (₹)');
    expect(lines[1]).toContain('210'); // ₹210 total in rupees, not paise

    const xlsx = await admin
      .get(`/reports/bilty-register/export?from=${today}&to=${today}`)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });
    expect(xlsx.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    const bytes = new Uint8Array(xlsx.body as Buffer);
    await wb.xlsx.load(bytes.buffer as ArrayBuffer);
    const values =
      wb.worksheets[0]
        ?.getSheetValues()
        .flat()
        .filter((v) => v !== undefined && v !== null) ?? [];
    expect(values).toContain(210);
    expect(await prisma.auditLog.count({ where: { action: 'report.exported' } })).toBe(2);
  });
});
