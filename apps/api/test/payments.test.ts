import { createHmac } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PaymentsService } from '../src/payments/payments.service';
import { RazorpayGateway } from '../src/payments/razorpay';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let payments: PaymentsService;
let owner: Client;
let partner: Client;
let partnerOps: Client;
let partnerId: string;

// Made-up test secrets: the stand-in signs exactly as Razorpay documents.
const KEY_SECRET = 'test-key-secret-not-real';
const WEBHOOK_SECRET = 'test-webhook-secret-not-real';
let orders = 0;
class FakeRazorpay extends RazorpayGateway {
  constructor() {
    super('rzp_test_fake', KEY_SECRET, WEBHOOK_SECRET);
  }
  override async createOrder() {
    orders += 1;
    return { id: `order_test${orders}` };
  }
}
const sign = (orderId: string, paymentId: string) =>
  createHmac('sha256', KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
  payments = app.get(PaymentsService);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  payments.useGateway(new FakeRazorpay());
  const naad = await prisma.tenant.create({
    data: { slug: 'naad', name: 'Naad Logistics', isPlatform: true },
  });
  const p = await prisma.tenant.create({ data: { slug: 'partner', name: 'Partner Cargo' } });
  partnerId = p.id;
  owner = await loginAs(app, prisma, naad, ['SUPER_ADMIN']);
  partner = await loginAs(app, prisma, p, ['ADMIN']);
  partnerOps = await loginAs(app, prisma, p, ['OPS']);
});

describe('paying online (Razorpay)', () => {
  it('credits the wallet once, only after Razorpay’s signature checks out', async () => {
    expect((await partner.get('/billing/online')).body).toEqual({ enabled: true });
    // The platform itself doesn't pay; Operations can't; amounts are bounded.
    expect((await owner.post('/billing/online/orders', { amountPaise: 50_000 })).status).toBe(403);
    expect((await partnerOps.post('/billing/online/orders', { amountPaise: 50_000 })).status).toBe(
      403,
    );
    expect((await partner.post('/billing/online/orders', { amountPaise: 99 })).status).toBe(400);

    const order = await partner.post('/billing/online/orders', { amountPaise: 50_000 });
    expect(order.status, JSON.stringify(order.body)).toBe(201);
    expect(order.body).toMatchObject({
      orderId: 'order_test1',
      keyId: 'rzp_test_fake',
      amountPaise: 50_000,
      currency: 'INR',
    });
    expect(JSON.stringify(order.body)).not.toContain(KEY_SECRET);

    // A forged signature credits nothing.
    const forged = await partner.post('/billing/online/confirm', {
      orderId: 'order_test1',
      paymentId: 'pay_test1',
      signature: 'a'.repeat(64),
    });
    expect(forged.status).toBe(400);
    expect((await partner.get('/billing')).body.wallet.balancePaise).toBe(0);

    const ok = await partner.post('/billing/online/confirm', {
      orderId: 'order_test1',
      paymentId: 'pay_test1',
      signature: sign('order_test1', 'pay_test1'),
    });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.balancePaise).toBe(50_000);
    expect(ok.body.entries[0]).toMatchObject({
      kind: 'TOPUP',
      amountPaise: 50_000,
      reference: 'pay_test1',
      note: 'Paid online (Razorpay)',
    });

    // Razorpay's webhook for the same payment, and a second confirm, change nothing.
    const body = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_test1', order_id: 'order_test1' } } },
    });
    const hook = (b: string, signature: string) =>
      request(app.getHttpServer())
        .post('/public/razorpay/webhook')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signature)
        .send(b);
    const webhookSig = (b: string) => createHmac('sha256', WEBHOOK_SECRET).update(b).digest('hex');
    expect((await hook(body, webhookSig(body))).status).toBe(200);
    await partner.post('/billing/online/confirm', {
      orderId: 'order_test1',
      paymentId: 'pay_test1',
      signature: sign('order_test1', 'pay_test1'),
    });
    expect((await partner.get('/billing')).body.wallet.balancePaise).toBe(50_000);

    // The window closed early: the webhook alone credits the payment.
    await partner.post('/billing/online/orders', { amountPaise: 30_000 });
    const second = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_test2', order_id: 'order_test2' } } },
    });
    expect((await hook(second, 'b'.repeat(64))).status).toBe(400);
    expect((await hook(second, webhookSig(second))).status).toBe(200);
    expect((await partner.get('/billing')).body.wallet.balancePaise).toBe(80_000);
    expect(await prisma.auditLog.count({ where: { action: 'online_payment.credited' } })).toBe(2);

    // Another company can't confirm this company's order.
    expect(
      (
        await owner.post('/billing/online/confirm', {
          orderId: 'order_test2',
          paymentId: 'pay_test2',
          signature: sign('order_test2', 'pay_test2'),
        })
      ).status,
    ).toBe(404);
    expect(partnerId).toBeTruthy();
  });

  it('is off until Razorpay is set up', async () => {
    payments.useGateway(null);
    expect((await partner.get('/billing/online')).body).toEqual({ enabled: false });
    expect((await partner.post('/billing/online/orders', { amountPaise: 50_000 })).status).toBe(
      503,
    );
  });
});
