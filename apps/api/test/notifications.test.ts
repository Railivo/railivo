import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NotificationChannel } from '@railivo/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NoDriver } from '../src/notifications/drivers';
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

/** A fake provider: WhatsApp fails for numbers ending in 0, SMS always works. */
const sent: { channel: NotificationChannel; mobile: string; body: string }[] = [];
const fake = {
  name: 'Test',
  connected: true,
  async send(channel: NotificationChannel, mobile: string, body: string) {
    if (channel === 'WHATSAPP' && mobile.endsWith('0'))
      return { ok: false, error: 'not on WhatsApp' };
    sent.push({ channel, mobile, body });
    return { ok: true, providerRef: `t-${sent.length}` };
  },
};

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
  const cities: [string, string][] = [
    ['RJT', 'Rajkot'],
    ['HWH', 'Howrah'],
  ];
  for (const [code, city] of cities)
    st[code] = (await admin.post('/stations', { code, name: code, cityName: city })).body.id;
});

async function bilty(consignorMobile: string | undefined, consigneeMobile: string) {
  const res = await ops.post('/bilties', {
    branchId,
    mode: 'RAIL',
    biltyDate: '2026-11-05',
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    consignor: { name: 'Sender', mobile: consignorMobile },
    consignee: { name: 'Receiver', mobile: consigneeMobile },
    packages: 3,
    actualWeightGrams: 10_000,
    chargeableWeightGrams: 10_000,
    rateBasis: 'FIXED',
    fixedAmountPaise: 100_000,
    paymentType: 'PAID',
    deliveryType: 'STATION',
    riskType: 'OWNER',
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { id: string; number: string };
}

describe('customer notifications', () => {
  it('sends nothing until the company switches messages on', async () => {
    const b = await bilty('9800000001', '9830000002');
    expect((await ops.get(`/bilties/${b.id}/messages`)).body).toEqual([]);
    expect((await ops.put('/settings/notifications', { enabled: true })).status).toBe(403);
    const s = (await admin.get('/settings/notifications')).body;
    expect(s.enabled).toBe(false);
    expect(s.provider.connected).toBe(true);
  });

  it('queues a message per party on each step, and sends by WhatsApp or else SMS', async () => {
    expect(
      (
        await admin.put('/settings/notifications', {
          enabled: true,
          language: 'en',
          templates: {
            BILTY_CREATED: { en: '{company}: {number} for {consignee}, {packages} pkgs' },
          },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await admin.put('/settings/notifications', {
          enabled: true,
          templates: { BILTY_CREATED: { en: 'Hi {name}' } },
        })
      ).status,
    ).toBe(400);
    expect(
      await prisma.auditLog.count({ where: { action: 'settings.notifications_updated' } }),
    ).toBe(1);

    // Consignee's number isn't on WhatsApp (ends in 0); consignor has none.
    const b = await bilty(undefined, '+91 98300 00010');
    let log = (await ops.get(`/bilties/${b.id}/messages`)).body;
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      event: 'BILTY_CREATED',
      recipient: 'CONSIGNEE',
      mobile: '9830000010',
      status: 'QUEUED',
      body: `Naad Logistics: ${b.number} for Receiver, 3 pkgs`,
    });

    expect(await notifications.dispatchDue()).toBe(1);
    log = (await ops.get(`/bilties/${b.id}/messages`)).body;
    expect(log[0]).toMatchObject({ status: 'SENT', channel: 'SMS', attempts: 1 });
    expect(sent).toEqual([{ channel: 'SMS', mobile: '9830000010', body: log[0].body }]);

    // A step: loaded. The consignee hears about it by default.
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
    log = (await ops.get(`/bilties/${b.id}/messages`)).body;
    expect(log.map((m: { event: string }) => m.event)).toEqual(['BILTY_CREATED', 'LOADED']);
    expect(log[1].body).toContain('train 22957 to Howrah');
  });

  it('tells the sender why a bilty is held, and both parties when it is sent back', async () => {
    await admin.put('/settings/notifications', { enabled: true, language: 'en' });
    const b = await bilty('9800000001', '9830000002');
    const held = await ops.post(`/bilties/${b.id}/exception`, {
      action: 'HOLD',
      note: 'Weight is 14 kg, not 10 kg',
    });
    expect(held.status, JSON.stringify(held.body)).toBe(200);
    await ops.post(`/bilties/${b.id}/exception`, { action: 'RESUME' });
    await ops.post(`/bilties/${b.id}/exception`, { action: 'RETURN', note: 'Receiver refused' });
    const log = (await ops.get(`/bilties/${b.id}/messages`)).body as {
      event: string;
      recipient: string;
      body: string;
    }[];
    const hold = log.filter((m) => m.event === 'ON_HOLD');
    expect(hold).toEqual([
      expect.objectContaining({
        recipient: 'CONSIGNOR',
        body: `Naad Logistics: Bilty ${b.number} is on hold: Weight is 14 kg, not 10 kg. Please call us so we can send it on.`,
      }),
    ]);
    const back = log.filter((m) => m.event === 'RETURNING');
    expect(back.map((m) => m.recipient).sort()).toEqual(['CONSIGNEE', 'CONSIGNOR']);
    expect(back[0]?.body).toContain('sent back to Rajkot: Receiver refused.');
    // Resuming sends nothing.
    expect(log).toHaveLength(5);
  });

  it('records messages as not sent while no provider is connected, and retries failures', async () => {
    await admin.put('/settings/notifications', { enabled: true });
    notifications.useDriver(new NoDriver());
    const b = await bilty('9800000001', '9830000002');
    expect(await notifications.dispatchDue()).toBe(2);
    let log = (await ops.get(`/bilties/${b.id}/messages`)).body;
    expect(log.map((m: { status: string }) => m.status)).toEqual(['NOT_SENT', 'NOT_SENT']);
    expect(log[0].error).toMatch(/Not connected/);

    // A provider that is down: tried again later, then given up.
    notifications.useDriver({
      name: 'Down',
      connected: true,
      send: async () => ({ ok: false, error: 'provider down' }),
    });
    const c = await bilty(undefined, '9830000003');
    await notifications.dispatchDue();
    log = (await ops.get(`/bilties/${c.id}/messages`)).body;
    expect(log[0]).toMatchObject({ status: 'QUEUED', attempts: 1 });
    expect(log[0].error).toMatch(/WHATSAPP: provider down; SMS: provider down/);
    for (let i = 0; i < 2; i++) {
      await prisma.notificationMessage.updateMany({ data: { nextAttemptAt: new Date(0) } });
      await notifications.dispatchDue();
    }
    log = (await ops.get(`/bilties/${c.id}/messages`)).body;
    expect(log[0]).toMatchObject({ status: 'FAILED', attempts: 3 });
  });
});
