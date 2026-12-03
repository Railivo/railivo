import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase, roleIds } from './helpers';

let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Awaited<ReturnType<typeof loginAs>>;
let ops: Awaited<ReturnType<typeof loginAs>>;
let branchId: string;
let st: Record<string, string>;
let agents: Record<string, string>;

const PASSWORD = 'temporary-123';
const today = '2026-10-20';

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
  const roles = await roleIds(admin);
  branchId = (
    await admin.post('/branches', { code: 'RJT', name: 'Rajkot', city: 'Rajkot', stateCode: '24' })
  ).body.id;
  st = {};
  for (const code of ['RJT', 'HWH', 'DEE']) {
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
  }
  for (const to of ['HWH', 'DEE']) {
    await admin.post('/rates', {
      originStationId: st.RJT,
      destinationStationId: st[to],
      ratePerKgPaise: 2000,
    });
  }
  agents = {};
  for (const code of ['HWH', 'DEE']) {
    agents[code] = (
      await admin.post('/agents', {
        name: `${code} Agent`,
        phone: '9999999999',
        stationIds: [st[code]],
      })
    ).body.id;
    await admin.post('/users', {
      name: `${code} Login`,
      email: `${code.toLowerCase()}@naad.example`,
      accessRoleId: roles.AGENT,
      agentId: agents[code],
      password: PASSWORD,
    });
  }
});

async function agent(code: string) {
  const token = (
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ tenantSlug: 'naad', email: `${code.toLowerCase()}@naad.example`, password: PASSWORD })
  ).body.accessToken as string;
  const server = app.getHttpServer();
  return {
    /** Sends a photo, as the agent's phone does. */
    photo: (path: string, category: string) =>
      request(server)
        .post(path)
        .set('Authorization', `Bearer ${token}`)
        .attach('file', JPEG, 'photo.jpg')
        .field('category', category),
    get: (path: string) => request(server).get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, body?: object) =>
      request(server)
        .post(path)
        .set('Authorization', `Bearer ${token}`)
        .send(body ?? {}),
  };
}

// A JPEG's first bytes are enough: the API checks the bytes, not the name.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);

/** Books a bilty and moves it by load to "received at destination". */
async function received(to = 'HWH', extra: Record<string, unknown> = {}) {
  const b = (
    await ops.post('/bilties', {
      branchId,
      mode: 'RAIL',
      biltyDate: today,
      originStationId: st.RJT,
      destinationStationId: st[to],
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
    })
  ).body as { id: string; number: string; totals: { balancePaise: number } };
  const load = (
    await ops.post('/loads', {
      branchId,
      originStationId: st.RJT,
      destinationStationId: st[to],
      trainNumber: '22957',
    })
  ).body;
  await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [b.id] });
  await ops.post(`/loads/${load.id}/loaded`, { reportedBy: 'Agent by phone' });
  await ops.post(`/loads/${load.id}/arrived`, {});
  const res = await ops.post(`/loads/${load.id}/receive`, {});
  expect(res.status).toBe(200);
  return { id: b.id, number: b.number, due: b.totals.balancePaise };
}

const cash = (amountPaise: number, extra: Record<string, unknown> = {}) => ({
  amountPaise,
  mode: 'CASH',
  collectedBy: 'AGENT',
  receivedOn: today,
  ...extra,
});

describe('delivery', () => {
  it('lets the destination agent collect To Pay, keep a service charge and deliver', async () => {
    const b = await received();
    expect(b.due).toBe(21000); // 10 kg × ₹20 + 5% GST
    const hwh = await agent('HWH');
    expect(
      (await hwh.get('/agent/deliveries?view=waiting')).body.map((d: { id: string }) => d.id),
    ).toEqual([b.id]);

    const res = await hwh.post(`/agent/bilties/${b.id}/deliver`, {
      receiverName: 'Ramesh',
      collection: cash(21000, { serviceChargePaise: 1500 }),
    });
    expect(res.status, JSON.stringify(res.body)).toBe(204);

    const bilty = (await ops.get(`/bilties/${b.id}`)).body;
    expect(bilty).toMatchObject({
      status: 'DELIVERED',
      collectedPaise: 21000,
      outstandingPaise: 0,
    });
    expect(bilty.delivery).toMatchObject({
      receiverName: 'Ramesh',
      deliveredWithBalanceDue: false,
    });
    const events = (await ops.get(`/bilties/${b.id}/events`)).body.map(
      (e: { toStatus: string; source: string }) => `${e.toStatus}:${e.source}`,
    );
    expect(events.slice(-2)).toEqual(['READY_FOR_COLLECTION:AGENT', 'DELIVERED:AGENT']);

    // The agent now owes the collection less their charge.
    const balance = (await ops.get(`/agent-balances/${agents.HWH}`)).body;
    expect(balance.balance).toMatchObject({
      collectedPaise: 21000,
      serviceChargePaise: 1500,
      outstandingPaise: 19500,
    });
    expect((await hwh.get('/agent/balance')).body.balance.outstandingPaise).toBe(19500);
  });

  it('refuses delivery with To Pay unpaid, unless the office overrides with a reason', async () => {
    const b = await received();
    const hwh = await agent('HWH');
    expect((await hwh.post(`/agent/bilties/${b.id}/deliver`, {})).body.message).toMatch(
      /Collect the To Pay amount/,
    );
    expect(
      (await hwh.post(`/agent/bilties/${b.id}/deliver`, { allowBalanceDue: true, note: 'x' }))
        .status,
    ).toBe(400);
    // Operations has Edit on deliveries, not Full.
    expect(
      (await ops.post(`/bilties/${b.id}/deliver`, { allowBalanceDue: true, note: 'Credit agreed' }))
        .body.message,
    ).toMatch(/Only the office/);
    expect(
      (await admin.post(`/bilties/${b.id}/deliver`, { allowBalanceDue: true })).body.message,
    ).toMatch(/Say why/);
    expect(
      (
        await admin.post(`/bilties/${b.id}/deliver`, {
          allowBalanceDue: true,
          note: 'Credit agreed by owner',
        })
      ).status,
    ).toBe(204);

    const bilty = (await ops.get(`/bilties/${b.id}`)).body;
    expect(bilty.delivery.deliveredWithBalanceDue).toBe(true);
    expect(
      (await ops.get('/deliveries?view=due')).body.map(
        (d: { id: string; outstandingPaise: number }) => [d.id, d.outstandingPaise],
      ),
    ).toEqual([[b.id, 21000]]);
  });

  it('takes payments made straight to the office, and never more than is due', async () => {
    const b = await received();
    const office = {
      amountPaise: 21000,
      mode: 'UPI',
      collectedBy: 'OFFICE',
      reference: 'UPI-123',
      receivedOn: today,
    };
    expect(
      (await ops.post(`/bilties/${b.id}/collections`, { ...office, amountPaise: 21001 })).status,
    ).toBe(400);
    expect(
      (await ops.post(`/bilties/${b.id}/collections`, { ...office, serviceChargePaise: 10 }))
        .status,
    ).toBe(400);
    expect((await ops.post(`/bilties/${b.id}/collections`, office)).status).toBe(201);
    expect(
      (await ops.post(`/bilties/${b.id}/collections`, { ...office, amountPaise: 1 })).body.message,
    ).toMatch(/Nothing is due/);
    // Paid in full, so the agent can hand it over without collecting.
    expect((await (await agent('HWH')).post(`/agent/bilties/${b.id}/deliver`, {})).status).toBe(
      204,
    );
  });

  it('needs the receiver and a POD photo at stations that need proof of delivery', async () => {
    await admin.put(`/stations/${st.HWH}`, {
      code: 'HWH',
      name: 'HWH',
      cityName: 'HWH',
      podRequired: true,
    });
    const b = await received('HWH', { paymentType: 'PAID' });
    expect((await ops.post(`/bilties/${b.id}/deliver`, {})).body.message).toMatch(
      /receiver’s name/,
    );
    const receiver = { receiverName: 'Ramesh', receiverMobile: '9830000001' };
    const hwh = await agent('HWH');
    expect((await hwh.post(`/agent/bilties/${b.id}/deliver`, receiver)).body.message).toMatch(
      /proof-of-delivery photo/,
    );

    // Another station's agent can't add photos to it.
    const dee = await agent('DEE');
    expect((await dee.photo(`/agent/bilties/${b.id}/photos`, 'POD')).status).toBe(404);

    // The agent takes the POD photo, then delivers.
    const pod = await hwh.photo(`/agent/bilties/${b.id}/photos`, 'POD');
    expect(pod.status, JSON.stringify(pod.body)).toBe(201);
    const waiting = await hwh.get('/agent/deliveries?view=waiting');
    expect(waiting.body[0]).toMatchObject({ podRequired: true, podPhotos: 1 });
    expect((await hwh.post(`/agent/bilties/${b.id}/deliver`, receiver)).status).toBe(204);
    expect((await ops.get(`/bilties/${b.id}`)).body.delivery).toMatchObject({
      podRequired: true,
      podPhotos: 1,
    });

    // The agent sees it in their photos; the office sees it on the bilty.
    expect((await hwh.get('/agent/photos')).body.map((p: { id: string }) => p.id)).toEqual([
      pod.body.id,
    ]);
    expect((await dee.get('/agent/photos')).body).toEqual([]);
    expect((await ops.get(`/photos?biltyId=${b.id}&category=POD`)).body).toHaveLength(1);

    // Agents remove only their own photos.
    expect(
      (await dee.post(`/agent/photos/${pod.body.id}/remove`, { reason: 'Mine?' })).status,
    ).toBe(404);
    expect(
      (await hwh.post(`/agent/photos/${pod.body.id}/remove`, { reason: 'Blurred' })).status,
    ).toBe(200);
  });

  it('lists stuck bilties as exceptions, and lets the office hold, return or mark them', async () => {
    const b = await received('HWH', {
      deliveryType: 'DOOR',
      deliveryAddress: 'Salt Lake, Kolkata',
      paymentType: 'PAID',
    });
    await ops.post(`/bilties/${b.id}/delivery-step`, { step: 'OUT_FOR_DELIVERY' });
    await ops.post(`/bilties/${b.id}/delivery-step`, {
      step: 'RECEIVED_AT_DESTINATION',
      note: 'Shop closed',
    });
    const list = async (kind = 'DELIVERY_FAILED') =>
      (await ops.get(`/bilties/exceptions?kind=${kind}`)).body;
    let ex = await list();
    expect(ex.counts).toMatchObject({ DELIVERY_FAILED: 1, ON_HOLD: 0, LOST: 0 });
    expect(ex.rows[0]).toMatchObject({ number: b.number, note: 'Shop closed', route: 'RJT → HWH' });

    // Ops can hold and return it, but marking it lost needs Bilties: Full.
    const actions = (await ops.get(`/bilties/${b.id}/exception-actions`)).body;
    expect(actions).toEqual(expect.arrayContaining(['HOLD', 'RETURN', 'DAMAGED']));
    expect(actions).not.toContain('LOST');
    expect((await admin.get(`/bilties/${b.id}/exception-actions`)).body).toContain('LOST');
    const act = (who: typeof ops, action: string, note?: string) =>
      who.post(`/bilties/${b.id}/exception`, { action, note });

    expect((await act(ops, 'HOLD')).status).toBe(400);
    expect((await act(ops, 'HOLD', 'Receiver disputes the weight')).body).toEqual({
      status: 'ON_HOLD',
      debitNote: null,
    });
    ex = await list('ON_HOLD');
    expect(ex.counts).toMatchObject({ DELIVERY_FAILED: 0, ON_HOLD: 1 });
    expect(ex.rows[0].note).toBe('Receiver disputes the weight');
    // Held for over a day, it becomes a task for ops; resuming closes it.
    const tasks = async () =>
      ((await ops.get('/office-tasks?view=all')).body as { title: string }[]).map((t) => t.title);
    await prisma.bilty.update({
      where: { id: b.id },
      data: { updatedAt: new Date(Date.now() - 2 * 24 * 3600_000) },
    });
    expect(await tasks()).toContain(`Resolve the hold on ${b.number}`);
    expect((await act(ops, 'RESUME')).body).toEqual({
      status: 'RECEIVED_AT_DESTINATION',
      debitNote: null,
    });
    expect(await tasks()).not.toContain(`Resolve the hold on ${b.number}`);
    expect((await act(ops, 'RESUME')).status).toBe(400);

    expect((await act(ops, 'RETURN', 'Receiver refused it')).body).toEqual({
      status: 'RETURN_TO_ORIGIN',
      debitNote: null,
    });
    expect((await list('RETURN_TO_ORIGIN')).rows).toHaveLength(1);
    expect((await act(ops, 'LOST', 'Not found at Howrah')).status).toBe(403);
    expect((await act(admin, 'LOST', 'Not found at Howrah')).body).toEqual({
      status: 'LOST',
      debitNote: null,
    });
    expect((await act(admin, 'RETURNED')).status).toBe(400);
    expect((await list('LOST')).counts.LOST).toBe(1);

    const audit = await prisma.auditLog.findMany({
      where: {
        entityId: b.id,
        action: { in: ['bilty.hold', 'bilty.resume', 'bilty.return', 'bilty.lost'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(audit.map((x) => x.action)).toEqual([
      'bilty.hold',
      'bilty.resume',
      'bilty.return',
      'bilty.lost',
    ]);
  });

  it('charges for bringing a bilty back as a debit note with GST', async () => {
    const b = await received('HWH', { paymentType: 'PAID' });
    const act = (body: Record<string, unknown>) => ops.post(`/bilties/${b.id}/exception`, body);
    await act({ action: 'RETURN', note: 'Receiver refused it' });
    // Charges only go with marking it returned.
    expect(
      (await act({ action: 'RETURN', note: 'again', returnChargesPaise: 10_000 })).status,
    ).toBe(400);
    const before = (await ops.get(`/bilties/${b.id}`)).body;

    const res = await act({
      action: 'RETURNED',
      note: 'Freight back to Rajkot',
      returnChargesPaise: 10_000,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({
      status: 'RETURNED',
      debitNote: expect.stringMatching(/\/DN\//),
    });
    const notes = await prisma.biltyNote.findMany({ where: { biltyId: b.id } });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      kind: 'DEBIT',
      taxablePaise: 10_000,
      reason: 'Return to origin charges: Freight back to Rajkot',
    });
    expect(notes[0]?.totalTaxPaise).toBeGreaterThan(0);
    const after = (await ops.get(`/bilties/${b.id}`)).body;
    expect(after.outstandingPaise).toBe(before.outstandingPaise + (notes[0]?.totalPaise ?? 0));
    const audit = await prisma.auditLog.findFirst({ where: { action: 'bilty.returned' } });
    expect(audit?.data).toMatchObject({
      debitNote: res.body.debitNote,
      returnChargesPaise: 10_000,
    });
  });

  it('stops an agent collecting more To Pay cash than their wallet and credit limit allow', async () => {
    const hwh = await agent('HWH');
    const deliver = (id: string, due: number) =>
      hwh.post(`/agent/bilties/${id}/deliver`, { receiverName: 'Ramesh', collection: cash(due) });
    const first = await received();
    const second = await received();
    const third = await received();
    // No limit set: as before.
    expect((await deliver(first.id, first.due)).status).toBe(204);

    // A limit of ₹300 with an empty wallet: they hold ₹210 already, so another ₹210 is refused.
    const wallet = { holder: 'AGENT', holderId: agents.HWH };
    await admin.put('/wallets/credit', { ...wallet, creditLimitPaise: 30_000 });
    const refused = await deliver(second.id, second.due);
    expect(refused.status).toBe(400);
    expect(refused.body.message).toMatch(/already hold ₹210\.00.*Send money to the office first/);
    expect((await ops.get(`/bilties/${second.id}`)).body.status).not.toBe('DELIVERED');

    // Money in their wallet makes room; the wallet page shows what they hold and the room left.
    await admin.post('/wallets/entries', {
      ...wallet,
      amountPaise: 20_000,
      entryDate: today,
      mode: 'CASH',
    });
    expect((await deliver(second.id, second.due)).status).toBe(204);
    const w = (await hwh.get('/agent/wallet')).body;
    expect(w.agent).toEqual({ heldPaise: 42_000, roomPaise: 50_000 - 42_000 });
    // ₹80 of room left is not enough for ₹210.
    expect((await deliver(third.id, third.due)).status).toBe(400);
    // The office can still record what the agent collected: the cash is with them either way.
    expect(
      (
        await ops.post(`/bilties/${third.id}/collections`, {
          ...cash(third.due),
          collectedBy: 'AGENT',
          agentId: agents.HWH,
        })
      ).status,
    ).toBe(201);
  });

  it('sends door deliveries out, and back to the agent after a failed attempt', async () => {
    const b = await received('HWH', {
      deliveryType: 'DOOR',
      deliveryAddress: 'Salt Lake, Kolkata',
      paymentType: 'PAID',
    });
    expect(
      (await ops.post(`/bilties/${b.id}/delivery-step`, { step: 'OUT_FOR_DELIVERY' })).status,
    ).toBe(204);
    expect(
      (
        await ops.post(`/bilties/${b.id}/delivery-step`, {
          step: 'RECEIVED_AT_DESTINATION',
          note: 'Shop closed',
        })
      ).status,
    ).toBe(204);
    expect((await ops.get(`/bilties/${b.id}`)).body.status).toBe('RECEIVED_AT_DESTINATION');
    expect((await ops.post(`/bilties/${b.id}/deliver`, {})).status).toBe(204);
    const events = (await ops.get(`/bilties/${b.id}/events`)).body.map(
      (e: { toStatus: string }) => e.toStatus,
    );
    expect(events.slice(-4)).toEqual([
      'OUT_FOR_DELIVERY',
      'RECEIVED_AT_DESTINATION',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]);
  });

  it('keeps agents to bilties coming to their own stations', async () => {
    const b = await received('HWH');
    const dee = await agent('DEE');
    expect(
      (await dee.post(`/agent/bilties/${b.id}/deliver`, { collection: cash(21000) })).status,
    ).toBe(403);
    expect((await dee.get('/agent/deliveries?view=waiting')).body).toEqual([]);
    // Agents only record their own collections.
    const hwh = await agent('HWH');
    expect(
      (
        await hwh.post(`/agent/bilties/${b.id}/collections`, {
          ...cash(100),
          collectedBy: 'OFFICE',
        })
      ).status,
    ).toBe(403);
    // A bilty still on the train can't be delivered.
    const early = (
      await ops.post('/bilties', {
        branchId,
        mode: 'RAIL',
        biltyDate: today,
        originStationId: st.RJT,
        destinationStationId: st.HWH,
        consignor: { name: 'S' },
        consignee: { name: 'R' },
        packages: 1,
        actualWeightGrams: 1000,
        chargeableWeightGrams: 1000,
        rateBasis: 'PER_KG',
        paymentType: 'PAID',
        deliveryType: 'STATION',
        riskType: 'OWNER',
      })
    ).body;
    expect((await ops.post(`/bilties/${early.id}/deliver`, {})).body.message).toMatch(
      /not been received/,
    );
  });
});

describe('agent remittances', () => {
  it('settles what an agent owes, and can be undone', async () => {
    const hwh = await agent('HWH');
    const one = await received();
    const two = await received();
    await hwh.post(`/agent/bilties/${one.id}/deliver`, {
      collection: cash(21000, { serviceChargePaise: 1000 }),
    });
    await hwh.post(`/agent/bilties/${two.id}/deliver`, {
      collection: cash(21000, { serviceChargePaise: 2000 }),
    });

    const statement = (await ops.get(`/agent-balances/${agents.HWH}`)).body;
    expect(statement.balance.outstandingPaise).toBe(39000);
    const ids = statement.unremitted.map((c: { id: string }) => c.id);

    const remit = {
      agentId: agents.HWH,
      collectionIds: ids,
      mode: 'BANK_TRANSFER',
      reference: 'NEFT 1',
      receivedOn: today,
    };
    // Operations can see balances but recording money needs Full.
    expect((await ops.post('/remittances', { ...remit, amountPaise: 39000 })).status).toBe(403);
    expect(
      (await admin.post('/remittances', { ...remit, amountPaise: 39001 })).body.message,
    ).toMatch(/add up to ₹390.00/);
    const r = await admin.post('/remittances', { ...remit, amountPaise: 39000 });
    expect(r.status).toBe(201);
    expect((await ops.get('/agent-balances')).body[0]).toMatchObject({
      outstandingPaise: 0,
      remittedPaise: 39000,
    });
    expect((await admin.post('/remittances', { ...remit, amountPaise: 39000 })).status).toBe(400);

    // A settled collection can't be cancelled until the remittance is.
    const c = ids[0];
    expect((await admin.post(`/collections/${c}/cancel`, { reason: 'Wrong bilty' })).status).toBe(
      400,
    );
    expect(
      (await admin.post(`/remittances/${r.body.id}/cancel`, { reason: 'Bank reversed it' })).status,
    ).toBe(204);
    expect((await ops.get(`/agent-balances/${agents.HWH}`)).body.balance.outstandingPaise).toBe(
      39000,
    );
    expect((await ops.post(`/collections/${c}/cancel`, { reason: 'Wrong bilty' })).status).toBe(
      403,
    );
    expect((await admin.post(`/collections/${c}/cancel`, { reason: 'Wrong bilty' })).status).toBe(
      204,
    );
    expect((await ops.get(`/bilties/${one.id}`)).body).toMatchObject({
      collectedPaise: 0,
      outstandingPaise: 21000,
    });
    expect(
      await prisma.auditLog.count({
        where: {
          action: { in: ['remittance.recorded', 'remittance.cancelled', 'collection.cancelled'] },
        },
      }),
    ).toBe(3);
  });

  it('accepts part payments only with the part-payment permission, oldest bilties first', async () => {
    const hwh = await agent('HWH');
    const one = await received();
    const two = await received();
    await hwh.post(`/agent/bilties/${one.id}/deliver`, {
      collection: cash(21000, { serviceChargePaise: 1000 }),
    });
    await hwh.post(`/agent/bilties/${two.id}/deliver`, {
      collection: cash(21000, { serviceChargePaise: 2000 }),
    });
    const statement = `/agent-balances/${agents.HWH}`;
    const ids = (await ops.get(statement)).body.unremitted.map((c: { id: string }) => c.id);
    const remit = { agentId: agents.HWH, collectionIds: ids, mode: 'CASH', receivedOn: today };

    // Accounts has full access to deliveries but not part payments.
    const roles = await roleIds(admin);
    await admin.post('/users', {
      name: 'Acc',
      email: 'acc@naad.example',
      accessRoleId: roles.ACCOUNTS,
      password: PASSWORD,
    });
    const accToken = (
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ tenantSlug: 'naad', email: 'acc@naad.example', password: PASSWORD })
    ).body.accessToken;
    const acc = (path: string, body: object) =>
      request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${accToken}`).send(body);
    const denied = await acc('/remittances', { ...remit, amountPaise: 25000 });
    expect(denied.status).toBe(403);
    expect(denied.body.message).toMatch(/Agent part payments/);

    // Admin has it, and must say why.
    expect(
      (await admin.post('/remittances', { ...remit, amountPaise: 25000 })).body.message,
    ).toMatch(/Say why/);
    const part = await admin.post('/remittances', {
      ...remit,
      amountPaise: 25000,
      note: 'Rest next week',
    });
    expect(part.status).toBe(201);

    // ₹200 settled the first bilty in full; ₹50 went to the second, ₹140 is still due.
    const after = (await ops.get(statement)).body;
    expect(after.balance).toMatchObject({ outstandingPaise: 14000, remittedPaise: 25000 });
    expect(
      after.unremitted.map((c: { biltyNumber: string; remittedPaise: number }) => [
        c.biltyNumber,
        c.remittedPaise,
      ]),
    ).toEqual([[two.number, 5000]]);

    // The rest, in full, needs no special permission.
    expect(
      (
        await acc('/remittances', {
          ...remit,
          collectionIds: [after.unremitted[0].id],
          amountPaise: 14000,
        })
      ).status,
    ).toBe(201);
    expect((await ops.get('/agent-balances')).body[0].outstandingPaise).toBe(0);

    // Cancelling the part payment puts its ₹250 back on the agent.
    expect(
      (await admin.post(`/remittances/${part.body.id}/cancel`, { reason: 'Entered twice' })).status,
    ).toBe(204);
    expect((await ops.get(statement)).body.balance.outstandingPaise).toBe(25000);
  });
});
