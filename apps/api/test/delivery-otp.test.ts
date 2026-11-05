import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NotificationChannel } from '@railivo/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NotificationsService } from '../src/notifications/notifications.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let notifications: NotificationsService;
let admin: Client;
let ops: Client;
let branchId: string;
let st: Record<string, string>;

/** A fake provider that keeps what it sent; WhatsApp and SMS fail for numbers ending in 9. */
const sent: { channel: NotificationChannel; mobile: string; body: string }[] = [];
const fake = {
  name: 'Test',
  connected: true,
  async send(channel: NotificationChannel, mobile: string, body: string) {
    if (channel !== 'VOICE' && mobile.endsWith('9')) return { ok: false, error: 'unreachable' };
    sent.push({ channel, mobile, body });
    return { ok: true };
  },
};
const lastCode = () => /Delivery code: (\d{4})/.exec(sent.at(-1)?.body ?? '')?.[1] ?? '';

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
  notifications = app.get(NotificationsService);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  sent.length = 0;
  notifications.useDriver(fake);
  const naad = await prisma.tenant.create({ data: { slug: 'naad', name: 'Naad Logistics' } });
  admin = await loginAs(app, prisma, naad, ['ADMIN']);
  ops = await loginAs(app, prisma, naad, ['OPS']);
  branchId = (
    await admin.post('/branches', { code: 'RJT', name: 'Rajkot', city: 'Rajkot', stateCode: '24' })
  ).body.id;
  st = {};
  for (const code of ['RJT', 'HWH'])
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
});

/** A bilty received at the destination, ready to be handed over. */
async function received(consigneeMobile: string) {
  const b = (
    await ops.post('/bilties', {
      branchId,
      mode: 'RAIL',
      biltyDate: '2026-11-05',
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      consignor: { name: 'Sender' },
      consignee: { name: 'Receiver', mobile: consigneeMobile },
      packages: 1,
      actualWeightGrams: 5_000,
      chargeableWeightGrams: 5_000,
      rateBasis: 'FIXED',
      fixedAmountPaise: 50_000,
      paymentType: 'PAID',
      deliveryType: 'STATION',
      riskType: 'OWNER',
    })
  ).body;
  const load = (
    await ops.post('/loads', {
      branchId,
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      trainNumber: '22957',
    })
  ).body;
  await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [b.id] });
  await ops.post(`/loads/${load.id}/loaded`, { reportedBy: 'Leaseholder' });
  await ops.post(`/loads/${load.id}/arrived`, {});
  await ops.post(`/loads/${load.id}/receive`, {});
  return b as { id: string; number: string };
}

describe('delivery codes', () => {
  it('needs codes switched on with messages', async () => {
    expect(
      (await admin.put('/settings/notifications', { enabled: false, deliveryOtp: true })).status,
    ).toBe(400);
  });

  it('sends a code when ready, masks it in the log, and needs it to deliver', async () => {
    await admin.put('/settings/notifications', { enabled: true, deliveryOtp: true });
    const b = await received('9830000002');
    // Codes are only sent with ready / out for delivery.
    expect((await ops.post(`/bilties/${b.id}/deliver`, { otp: '0000' })).body.issues).toEqual([
      { path: 'otp', message: expect.stringMatching(/No code has been sent/) },
    ]);

    await ops.post(`/bilties/${b.id}/delivery-step`, { step: 'READY_FOR_COLLECTION' });
    const bilty = (await ops.get(`/bilties/${b.id}`)).body;
    expect(bilty.delivery).toMatchObject({ otpRequired: true, otpSentAt: expect.any(String) });
    const log = (await ops.get(`/bilties/${b.id}/messages`)).body;
    const ready = log.find((m: { event: string }) => m.event === 'READY_FOR_COLLECTION');
    expect(ready.body).toContain('Delivery code: ••••');
    expect(await prisma.notificationMessage.count({ where: { secret: { not: null } } })).toBe(1);

    await notifications.dispatchDue();
    const code = lastCode();
    expect(code).toMatch(/^\d{4}$/);
    // Once sent, the code isn't kept with the message.
    expect(await prisma.notificationMessage.count({ where: { secret: { not: null } } })).toBe(0);

    // No code: refused. Ops (deliveries:EDIT) can't skip it.
    expect((await ops.post(`/bilties/${b.id}/deliver`, {})).status).toBe(400);
    expect(
      (await ops.post(`/bilties/${b.id}/deliver`, { withoutOtp: true, note: 'Lost phone' })).body
        .message,
    ).toMatch(/Only ops or an admin/);
    const wrong = code === '1111' ? '2222' : '1111';
    expect(
      (await ops.post(`/bilties/${b.id}/deliver`, { otp: wrong })).body.issues[0].message,
    ).toMatch(/not right. 4 tries left/);
    expect((await ops.post(`/bilties/${b.id}/deliver`, { otp: code })).status).toBe(204);
    const done = (await ops.get(`/bilties/${b.id}`)).body;
    expect(done.status).toBe('DELIVERED');
    expect((await prisma.bilty.findUnique({ where: { id: b.id } }))?.deliveryOtpHash).toBeNull();
  });

  it('locks after five wrong codes until a new one is sent, and admins may deliver without', async () => {
    await admin.put('/settings/notifications', { enabled: true, deliveryOtp: true });
    // WhatsApp and SMS can't reach this number: the code goes by voice call.
    const b = await received('9830000009');
    await ops.post(`/bilties/${b.id}/delivery-step`, { step: 'READY_FOR_COLLECTION' });
    await notifications.dispatchDue();
    expect(sent.at(-1)?.channel).toBe('VOICE');
    const first = lastCode();
    const wrong = first === '1111' ? '2222' : '1111';
    for (let i = 0; i < 5; i++) await ops.post(`/bilties/${b.id}/deliver`, { otp: wrong });
    expect(
      (await ops.post(`/bilties/${b.id}/deliver`, { otp: first })).body.issues[0].message,
    ).toMatch(/Too many wrong codes/);

    expect((await ops.post(`/bilties/${b.id}/delivery-code`, {})).status).toBe(204);
    await notifications.dispatchDue();
    const second = lastCode();
    expect(second).toMatch(/^\d{4}$/);
    // Three codes an hour at most.
    await ops.post(`/bilties/${b.id}/delivery-code`, {});
    expect((await ops.post(`/bilties/${b.id}/delivery-code`, {})).body.message).toMatch(
      /three times in the last hour/,
    );

    // An admin delivers without the code, saying why; it is audited.
    expect(
      (await admin.post(`/bilties/${b.id}/deliver`, { withoutOtp: true })).body.message,
    ).toMatch(/Say why/);
    expect(
      (
        await admin.post(`/bilties/${b.id}/deliver`, {
          withoutOtp: true,
          note: 'Consignee came in person with ID; phone lost',
        })
      ).status,
    ).toBe(204);
    expect(await prisma.auditLog.count({ where: { action: 'bilty.delivered_without_code' } })).toBe(
      1,
    );
  });
});
