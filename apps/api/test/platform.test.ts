import type { NestExpressApplication } from '@nestjs/platform-express';
import { previousMonth } from '@railivo/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { EmailMessage } from '../src/email/email';
import { EmailService } from '../src/email/email.service';
import { TenantBillingService } from '../src/platform/tenant-billing.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase, roleIds } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let owner: Client;
let naadAdmin: Client;
let partnerOwner: Client;
let partnerId: string;
let naadId: string;
/** Emails "sent" in a test, through a stand-in for the provider. */
let emails: EmailMessage[] = [];

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  emails = [];
  app.get(EmailService).useDriver({
    name: 'test',
    connected: true,
    send: async (m) => {
      emails.push(m);
      return { ok: true };
    },
  });
  const naad = await prisma.tenant.create({
    data: { slug: 'naad', name: 'Naad Logistics', isPlatform: true },
  });
  const partner = await prisma.tenant.create({ data: { slug: 'partner', name: 'Partner Cargo' } });
  naadId = naad.id;
  partnerId = partner.id;
  owner = await loginAs(app, prisma, naad, ['SUPER_ADMIN']);
  naadAdmin = await loginAs(app, prisma, naad, ['ADMIN']);
  partnerOwner = await loginAs(app, prisma, partner, ['SUPER_ADMIN']);
});

const branch = (client: Client, code: string) =>
  client.post('/branches', { code, name: code, city: code, stateCode: '24' });

describe('platform: plans and companies', () => {
  it('lets only the platform’s super admins manage plans and companies', async () => {
    expect((await owner.get('/auth/me')).body.platform).toBe(true);
    expect((await partnerOwner.get('/auth/me')).body.platform).toBe(false);
    expect((await naadAdmin.get('/auth/me')).body.platform).toBe(false);

    const plans = (await owner.get('/platform/plans')).body;
    expect(plans.map((p: { code: string }) => p.code)).toEqual([
      'STARTER',
      'BUSINESS',
      'ENTERPRISE',
    ]);
    // A super admin of another company, or an admin of the platform company: no.
    expect((await partnerOwner.get('/platform/plans')).status).toBe(403);
    expect((await naadAdmin.get('/platform/tenants')).status).toBe(403);

    const tenants = (await owner.get('/platform/tenants')).body;
    expect(tenants).toEqual([
      expect.objectContaining({
        name: 'Naad Logistics',
        isPlatform: true,
        status: 'ACTIVE',
        plan: null,
      }),
      expect.objectContaining({ name: 'Partner Cargo', isPlatform: false, users: 1 }),
    ]);
    // The platform company can't be suspended.
    expect(
      (
        await owner.put(`/platform/tenants/${naadId}/plan`, {
          planCode: 'STARTER',
          status: 'SUSPENDED',
          trialEndsAt: '',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await owner.put(`/platform/tenants/${partnerId}/plan`, {
          planCode: 'STARTER',
          status: 'TRIAL',
          trialEndsAt: '',
        })
      ).body.message,
    ).toMatch(/trial needs/);
    const moved = await owner.put(`/platform/tenants/${partnerId}/plan`, {
      planCode: 'STARTER',
      status: 'TRIAL',
      trialEndsAt: '2026-12-31',
    });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    expect(moved.body).toMatchObject({
      plan: { code: 'STARTER' },
      status: 'TRIAL',
      trialEndsAt: '2026-12-31',
    });
    expect(await prisma.auditLog.count({ where: { action: 'tenant.plan_changed' } })).toBe(1);
  });

  it('holds a company to its plan’s limits, and shows it its plan and use', async () => {
    await owner.get('/platform/plans');
    // A tiny plan: one branch, two logins.
    const tiny = {
      code: 'TINY',
      name: 'Tiny',
      monthlyFeePaise: 100_000,
      includedBilties: 10,
      extraBiltyPaise: 500,
      maxBranches: 1,
      maxUsers: 2,
      features: [],
    };
    const saved = await owner.put('/platform/plans', tiny);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect((await partnerOwner.put('/platform/plans', { ...tiny, name: 'Mine' })).status).toBe(403);
    await owner.put(`/platform/tenants/${partnerId}/plan`, {
      planCode: 'TINY',
      status: 'ACTIVE',
      trialEndsAt: '',
    });

    expect((await branch(partnerOwner, 'AAA')).status).toBe(201);
    const second = await branch(partnerOwner, 'BBB');
    expect(second.status).toBe(400);
    expect(second.body.message).toMatch(/Tiny plan allows 1 branches/);
    // The platform company has no plan, so no limits.
    expect((await branch(owner, 'RJT')).status).toBe(201);
    expect((await branch(owner, 'ADI')).status).toBe(201);

    const roles = await roleIds(partnerOwner);
    const addUser = (email: string) =>
      partnerOwner.post('/users', {
        name: email,
        email,
        accessRoleId: roles.OPS,
        password: 'temporary-123',
      });
    expect((await addUser('one@partner.example')).status).toBe(201);
    expect((await addUser('two@partner.example')).body.message).toMatch(/allows 2 logins/);

    const billing = (await partnerOwner.get('/billing')).body;
    expect(billing).toMatchObject({
      status: 'ACTIVE',
      plan: { code: 'TINY', maxBranches: 1 },
      usage: { bilties: 0, users: 2, branches: 1 },
      estimate: { feePaise: 100_000, extraBilties: 0, totalPaise: 100_000 },
    });
  });
});

describe('platform: company wallets and the monthly charge', () => {
  const thisMonth = new Date()
    .toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    .slice(0, 7);
  const lastMonth = previousMonth(thisMonth);
  const inLastMonth = new Date(`${lastMonth}-15T12:00:00+05:30`);

  it('charges last month’s fee and extra bilties once, from money the company paid in', async () => {
    await owner.get('/platform/plans');
    // Every bilty is extra on this plan: ₹1,000 a month and ₹5 a bilty.
    await owner.put('/platform/plans', {
      code: 'METER',
      name: 'Meter',
      monthlyFeePaise: 100_000,
      includedBilties: 0,
      extraBiltyPaise: 500,
      maxBranches: null,
      maxUsers: null,
      features: [],
    });
    await owner.put(`/platform/tenants/${partnerId}/plan`, {
      planCode: 'METER',
      status: 'ACTIVE',
      trialEndsAt: '',
    });
    // The company existed last month and booked one bilty in it.
    const branchId = (await branch(partnerOwner, 'AAA')).body.id;
    const st = async (code: string) =>
      (await partnerOwner.post('/stations', { code, name: code, cityName: code })).body.id;
    const book = () =>
      partnerOwner.post('/bilties', {
        branchId,
        mode: 'RAIL',
        biltyDate: `${thisMonth}-01`,
        originStationId: from,
        destinationStationId: to,
        consignor: { name: 'Sender' },
        consignee: { name: 'Receiver' },
        packages: 1,
        actualWeightGrams: 1_000,
        chargeableWeightGrams: 1_000,
        rateBasis: 'FIXED',
        fixedAmountPaise: 10_000,
        paymentType: 'PAID',
        deliveryType: 'STATION',
        riskType: 'OWNER',
      });
    const from = await st('AAA');
    const to = await st('BBB');
    const made = await book();
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    await prisma.bilty.update({ where: { id: made.body.id }, data: { createdAt: inLastMonth } });
    await prisma.tenant.update({ where: { id: partnerId }, data: { createdAt: inLastMonth } });

    // Only the platform charges, and only a month that has ended.
    expect((await partnerOwner.post('/platform/charge', { month: lastMonth })).status).toBe(403);
    expect((await owner.post('/platform/charge', { month: thisMonth })).body.message).toMatch(
      /once it has ended/,
    );
    expect((await owner.post('/platform/charge', { month: lastMonth })).body).toEqual({
      month: lastMonth,
      charged: 1,
    });
    // Again: nothing more.
    expect((await owner.post('/platform/charge', { month: lastMonth })).body.charged).toBe(0);
    let wallet = (await owner.get(`/platform/tenants/${partnerId}/wallet`)).body;
    // ₹1,005 for the month, plus 18% GST (₹180.90): ₹1,185.90.
    expect(wallet).toMatchObject({ balancePaise: -118_590, overdue: true });
    expect(
      wallet.entries.map((e: { kind: string; amountPaise: number }) => [e.kind, e.amountPaise]),
    ).toEqual(
      expect.arrayContaining([
        ['FEE', -100_000],
        ['USAGE', -500],
        ['GST', -18_090],
      ]),
    );
    // One tax invoice: both companies in Gujarat (the partner's branch), so CGST and SGST.
    const invoices = (await owner.get(`/platform/invoices?tenantId=${partnerId}`)).body;
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({
      month: lastMonth,
      number: expect.stringMatching(/\/SUB\/\d{2}-\d{2}\/0001$/),
      taxablePaise: 100_500,
      cgstPaise: 9_045,
      sgstPaise: 9_045,
      igstPaise: 0,
      totalPaise: 118_590,
      taxType: 'CGST_SGST',
      lines: [
        expect.objectContaining({ sac: '998314', taxablePaise: 100_000 }),
        expect.objectContaining({ taxablePaise: 500 }),
      ],
    });
    expect(wallet.entries[0].invoice).toEqual({ id: invoices[0].id, number: invoices[0].number });
    // The company sees and opens its own invoices; another company can't open them.
    expect((await partnerOwner.get('/billing/invoices')).body).toHaveLength(1);
    expect((await partnerOwner.get(`/billing/invoices/${invoices[0].id}`)).status).toBe(200);
    expect((await naadAdmin.get(`/billing/invoices/${invoices[0].id}`)).status).toBe(404);
    expect((await owner.get(`/billing/invoices/${invoices[0].id}`)).status).toBe(200);

    // The company pays in; only the platform records it, and the company sees it.
    expect(
      (
        await partnerOwner.post(`/platform/tenants/${partnerId}/wallet/entries`, {
          kind: 'TOPUP',
          amountPaise: 200_000,
          entryDate: `${thisMonth}-01`,
          mode: 'UPI',
        })
      ).status,
    ).toBe(403);
    const paid = await owner.post(`/platform/tenants/${partnerId}/wallet/entries`, {
      kind: 'TOPUP',
      amountPaise: 200_000,
      entryDate: `${thisMonth}-01`,
      mode: 'UPI',
      reference: 'UTR9',
    });
    expect(paid.status, JSON.stringify(paid.body)).toBe(201);
    expect(paid.body).toMatchObject({ balancePaise: 81_410, overdue: false });
    expect((await partnerOwner.get('/billing')).body.wallet).toMatchObject({
      balancePaise: 81_410,
    });
    expect(
      (await owner.get('/platform/tenants')).body.find((t: { id: string }) => t.id === partnerId),
    ).toMatchObject({
      walletBalancePaise: 81_410,
      overdue: false,
    });

    // A monthly charge is waived by cancelling its invoice, not one entry.
    const fee = paid.body.entries.find((e: { kind: string }) => e.kind === 'FEE');
    expect(
      (await owner.post(`/platform/wallet-entries/${fee.id}/cancel`, { reason: 'Free' })).body
        .message,
    ).toMatch(/cancel the invoice/);
    const cancelled = await owner.post(`/platform/invoices/${invoices[0].id}/cancel`, {
      reason: 'First month free',
    });
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(cancelled.body).toMatchObject({ month: lastMonth, cancelReason: 'First month free' });
    wallet = (await owner.get(`/platform/tenants/${partnerId}/wallet`)).body;
    expect(wallet.balancePaise).toBe(200_000);
    // The month can be charged again, with a new invoice number.
    expect((await owner.post('/platform/charge', { month: lastMonth })).body.charged).toBe(1);
    const again = (await owner.get(`/platform/invoices?tenantId=${partnerId}`)).body;
    expect(again.map((i: { number: string }) => i.number.slice(-4))).toEqual(['0002', '0001']);
    await owner.post(`/platform/invoices/${again[0].id}/cancel`, { reason: 'Waived' });

    // Suspended: no new bilties, with a reason.
    await owner.put(`/platform/tenants/${partnerId}/plan`, {
      planCode: 'METER',
      status: 'SUSPENDED',
      trialEndsAt: '',
    });
    const refused = await book();
    expect(refused.status).toBe(403);
    expect(refused.body.message).toMatch(/suspended/);
  });

  it('ends trials that are over, and doesn’t charge a month spent on trial', async () => {
    await owner.get('/platform/plans');
    await owner.put(`/platform/tenants/${partnerId}/plan`, {
      planCode: 'STARTER',
      status: 'TRIAL',
      trialEndsAt: `${thisMonth}-01`,
    });
    await prisma.tenant.update({ where: { id: partnerId }, data: { createdAt: inLastMonth } });
    const billing = app.get(TenantBillingService);
    // The trial ended this month, so last month was free; it is active from now on.
    const yesterday = new Date(Date.now() - 24 * 3600_000).toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    });
    await prisma.tenant.update({
      where: { id: partnerId },
      data: { trialEndsAt: new Date(yesterday) },
    });
    expect(await billing.endTrials()).toBe(1);
    expect((await partnerOwner.get('/billing')).body.status).toBe('ACTIVE');
    await prisma.tenant.update({
      where: { id: partnerId },
      data: { trialEndsAt: new Date(`${thisMonth}-01`) },
    });
    expect((await billing.chargeMonth(lastMonth, null)).charged).toBe(0);
  });
});

describe('platform: companies signing up', () => {
  const server = () => request(app.getHttpServer());
  const asking = {
    companyName: 'Shah Cargo',
    companyCode: 'shah-cargo',
    contactName: 'Ravi Shah',
    email: 'ravi@shah.test',
    mobile: '9876543210',
    city: 'Surat',
    planCode: 'BUSINESS',
  };

  it('takes a request on the website, and makes the company when the platform approves it', async () => {
    const plans = (await server().get('/public/plans')).body;
    expect(plans.map((p: { code: string }) => p.code)).toEqual([
      'STARTER',
      'BUSINESS',
      'ENTERPRISE',
    ]);
    expect(plans[0]).not.toHaveProperty('id');

    expect((await server().post('/public/signups').send(asking)).body).toEqual({ received: true });
    // The code is taken while the first request waits, and by companies already using Railivo.
    expect((await server().post('/public/signups').send(asking)).body.message).toMatch(/taken/);
    expect(
      (
        await server()
          .post('/public/signups')
          .send({ ...asking, companyCode: 'naad' })
      ).body.message,
    ).toMatch(/taken/);
    expect(
      (
        await server()
          .post('/public/signups')
          .send({ ...asking, companyCode: 'other', planCode: 'NOPE' })
      ).body.message,
    ).toMatch(/plans offered/);

    expect((await partnerOwner.get('/platform/signups')).status).toBe(403);
    const waiting = (await owner.get('/platform/signups?status=PENDING')).body;
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({ companyName: 'Shah Cargo', status: 'PENDING' });

    const approved = await owner.post(`/platform/signups/${waiting[0].id}/approve`);
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body).toMatchObject({
      companyCode: 'shah-cargo',
      email: 'ravi@shah.test',
      temporaryPassword: expect.any(String),
      emailed: true,
    });
    // The first sign-in is emailed to them.
    expect(emails).toHaveLength(1);
    expect(emails[0]?.to.address).toBe('ravi@shah.test');
    expect(emails[0]?.text).toContain('Company code: shah-cargo');
    expect(emails[0]?.text).toContain(approved.body.temporaryPassword);
    expect((await owner.post(`/platform/signups/${waiting[0].id}/approve`)).status).toBe(400);
    const company = (await owner.get('/platform/tenants')).body.find(
      (t: { slug: string }) => t.slug === 'shah-cargo',
    );
    expect(company).toMatchObject({
      name: 'Shah Cargo',
      status: 'TRIAL',
      plan: { code: 'BUSINESS' },
      trialEndsAt: approved.body.trialEndsAt,
    });

    // Its first user signs in with the company code and must set their own password.
    const login = await server().post('/auth/login').send({
      tenantSlug: 'shah-cargo',
      email: 'ravi@shah.test',
      password: approved.body.temporaryPassword,
    });
    expect(login.status, JSON.stringify(login.body)).toBe(200);
    expect(login.body.user).toMatchObject({
      roles: ['SUPER_ADMIN'],
      mustChangePassword: true,
      platform: false,
    });
    expect(await prisma.auditLog.count({ where: { action: 'signup.approved' } })).toBe(1);
  });

  it('rejects a request with a reason', async () => {
    await server().post('/public/signups').send(asking);
    const [r] = (await owner.get('/platform/signups')).body;
    expect((await owner.post(`/platform/signups/${r.id}/reject`, { reason: 'x' })).status).toBe(
      400,
    );
    const rejected = await owner.post(`/platform/signups/${r.id}/reject`, {
      reason: 'Not a logistics company',
    });
    expect(rejected.body).toMatchObject({ status: 'REJECTED', reason: 'Not a logistics company' });
    expect(emails.map((m) => m.to.address)).toEqual(['ravi@shah.test']);
    expect(emails[0]?.text).toContain('Reason: Not a logistics company');

    // Email not set up: approving still works and the screen says to send the sign-in by hand.
    app.get(EmailService).useDriver({
      name: 'none',
      connected: false,
      send: async () => ({ ok: false }),
    });
    // Its code is free again.
    expect((await server().post('/public/signups').send(asking)).body).toEqual({ received: true });
    const again = (await owner.get('/platform/signups?status=PENDING')).body[0];
    const approved = await owner.post(`/platform/signups/${again.id}/approve`);
    expect(approved.status).toBe(200);
    expect(approved.body.emailed).toBe(false);
  });
});

describe('platform: features by plan', () => {
  it('keeps a company to the features its plan includes, without losing what it has', async () => {
    await owner.get('/platform/plans');
    const onPlan = (planCode: string) =>
      owner.put(`/platform/tenants/${partnerId}/plan`, {
        planCode,
        status: 'ACTIVE',
        trialEndsAt: '',
      });
    const party = (await partnerOwner.post('/parties', { name: 'Shah Traders' })).body;
    const field = { entity: 'BILTY', key: 'po_no', label: 'PO number', type: 'TEXT' };
    const tries = async () => ({
      accounts: (await partnerOwner.get('/accounts/expenses')).status,
      portalLogin: (
        await partnerOwner.post(`/parties/${party.id}/portal-users`, {
          name: 'Asha',
          email: `asha${Date.now()}@shah.test`,
        })
      ).status,
      messages: (await partnerOwner.put('/settings/notifications', { enabled: true })).status,
      newField: (await partnerOwner.post('/custom-fields', field)).status,
      readFields: (await partnerOwner.get('/custom-fields')).status,
    });

    // Starter includes none of these; reading what exists still works.
    await onPlan('STARTER');
    expect((await partnerOwner.get('/auth/me')).body.features).toEqual([]);
    expect((await owner.get('/auth/me')).body.features).toBeNull();
    expect(await tries()).toEqual({
      accounts: 403,
      portalLogin: 403,
      messages: 403,
      newField: 403,
      readFields: 200,
    });
    const refused = await partnerOwner.get('/accounts/expenses');
    expect(refused.body.message).toMatch(
      /Accounts and Tally export is not part of your Railivo plan/,
    );

    // Business includes them all.
    await onPlan('BUSINESS');
    const open = await tries();
    expect(open.accounts).toBe(200);
    expect(open.portalLogin).toBe(201);
    expect(open.messages).toBe(200);
    expect(open.newField).toBe(201);

    // The platform company has no plan, so everything is open to it.
    expect((await owner.get('/accounts/expenses')).status).toBe(200);
  });
});

describe('platform: own brand and domain', () => {
  it('serves a company on its own address, with its own brand when its plan includes it', async () => {
    await owner.get('/platform/plans');
    const onPlan = (planCode: string) =>
      owner.put(`/platform/tenants/${partnerId}/plan`, {
        planCode,
        status: 'ACTIVE',
        trialEndsAt: '',
      });
    await onPlan('ENTERPRISE');
    const site = async (host: string) =>
      (await request(app.getHttpServer()).get(`/public/site?host=${encodeURIComponent(host)}`))
        .text;

    expect(
      (await owner.put(`/platform/tenants/${partnerId}/domain`, { customDomain: 'https://x.in' }))
        .status,
    ).toBe(400);
    expect(
      (await partnerOwner.put(`/platform/tenants/${partnerId}/domain`, { customDomain: 'p.in' }))
        .status,
    ).toBe(403);
    const set = await owner.put(`/platform/tenants/${partnerId}/domain`, {
      customDomain: 'Parcel.Partner.in',
    });
    expect(set.status, JSON.stringify(set.body)).toBe(200);
    expect(set.body.customDomain).toBe('parcel.partner.in');
    // One address, one company.
    expect(
      (await owner.put(`/platform/tenants/${naadId}/domain`, { customDomain: 'parcel.partner.in' }))
        .body.message,
    ).toMatch(/already used/);

    // The address (with any port, in any case) leads to the company and its brand.
    expect(JSON.parse(await site('PARCEL.partner.in:3000'))).toEqual({
      slug: 'partner',
      brand: { name: 'Partner Cargo', logoUrl: null },
    });
    expect(await site('unknown.example.com')).toBe('');
    expect((await partnerOwner.get('/auth/me')).body.brand).toEqual({
      name: 'Partner Cargo',
      logoUrl: null,
    });
    expect((await owner.get('/auth/me')).body.brand).toBeNull();

    // On a plan without its own brand, the address still leads to it, with Railivo's brand.
    await onPlan('BUSINESS');
    expect(JSON.parse(await site('parcel.partner.in'))).toEqual({ slug: 'partner', brand: null });
    expect((await partnerOwner.get('/auth/me')).body.brand).toBeNull();
    expect(await prisma.auditLog.count({ where: { action: 'tenant.domain_changed' } })).toBe(1);
  });
});
