import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Client;
let ops: Client;
let branchId: string;
let st: Record<string, string>;
let patel: { id: string; name: string };
let other: { id: string; name: string };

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
  patel = (await admin.post('/parties', { name: 'Patel Traders', mobile: '9876543210' })).body;
  other = (await admin.post('/parties', { name: 'Someone Else' })).body;
});

const bilty = async (consignor: { id: string; name: string }) => {
  const res = await ops.post('/bilties', {
    branchId,
    mode: 'RAIL',
    biltyDate: '2026-11-13',
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    consignor: { partyId: consignor.id, name: consignor.name },
    consignee: { name: 'Receiver' },
    packages: 3,
    actualWeightGrams: 30_000,
    chargeableWeightGrams: 30_000,
    rateBasis: 'FIXED',
    fixedAmountPaise: 60_000,
    paymentType: 'PAID',
    deliveryType: 'STATION',
    riskType: 'OWNER',
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { id: string; number: string };
};

async function portalLogin(partyId: string, email: string) {
  const made = await admin.post(`/parties/${partyId}/portal-users`, { name: 'Asha Patel', email });
  const res = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ tenantSlug: 'naad', email, password: made.body.temporaryPassword });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  const token = res.body.accessToken as string;
  return {
    token,
    get: (path: string) =>
      request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, body?: object) =>
      request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${token}`).send(body),
  };
}

// A real JPEG header is enough: the API checks the bytes, not the name.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);

function upload(token: string, path: string, fields: Record<string, string> = {}) {
  let req = request(app.getHttpServer())
    .post(path)
    .set('Authorization', `Bearer ${token}`)
    .attach('file', JPEG, 'photo.jpg');
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  return req;
}

const damaged = (biltyId: string, extra: Record<string, unknown> = {}) => ({
  biltyId,
  kind: 'DAMAGE',
  description: 'Two cartons arrived crushed and wet.',
  claimedPaise: 250_000,
  ...extra,
});

describe('claims', () => {
  it('lets a customer claim on their own shipment, and the office settle it', async () => {
    const mine = await bilty(patel);
    const theirs = await bilty(other);
    const customer = await portalLogin(patel.id, 'asha@patel.test');

    expect((await customer.post('/portal/claims', damaged(theirs.id))).status).toBe(404);
    expect(
      (await customer.post('/portal/claims', damaged(mine.id, { description: 'bad' }))).status,
    ).toBe(400);
    const raised = await customer.post('/portal/claims', damaged(mine.id));
    expect(raised.status, JSON.stringify(raised.body)).toBe(201);
    expect(raised.body).toMatchObject({
      number: expect.stringMatching(/\/CLM\/\d{2}-\d{2}\/0001$/),
      status: 'OPEN',
      raisedBy: 'CUSTOMER',
      bilty: { id: mine.id, number: mine.number },
      claimedPaise: 250_000,
    });
    expect(raised.body).not.toHaveProperty('investigationNote');
    // One open claim per shipment.
    expect((await customer.post('/portal/claims', damaged(mine.id))).status).toBe(400);

    // The office sees it, with the customer; the badge counts it.
    const listed = (await ops.get('/claims')).body;
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ party: { id: patel.id }, raisedByName: 'Asha Patel' });
    expect((await ops.get('/claims/open-count')).body).toEqual({ count: 1 });
    expect((await ops.get(`/claims?biltyId=${mine.id}`)).body).toHaveLength(1);
    expect((await ops.get(`/claims?biltyId=${theirs.id}`)).body).toHaveLength(0);

    const id = raised.body.id as string;
    const looking = await ops.post(`/claims/${id}/investigate`, { note: 'Asked RJT for photos' });
    expect(looking.body).toMatchObject({
      status: 'INVESTIGATING',
      investigationNote: 'Asked RJT for photos',
    });
    // Settling is for Bilties: Full.
    expect(
      (await ops.post(`/claims/${id}/settle`, { settledPaise: 200_000, note: 'Credit note' }))
        .status,
    ).toBe(403);
    expect((await admin.post(`/claims/${id}/settle`, { settledPaise: 200_000 })).status).toBe(400);
    const settled = await admin.post(`/claims/${id}/settle`, {
      settledPaise: 200_000,
      note: 'Credit note for two cartons',
      creditNote: false,
    });
    expect(settled.body).toMatchObject({
      status: 'SETTLED',
      settledPaise: 200_000,
      resolution: 'Credit note for two cartons',
    });
    expect(settled.body.resolvedAt).toBeTruthy();
    expect((await admin.post(`/claims/${id}/reject`, { reason: 'Changed my mind' })).status).toBe(
      400,
    );
    expect((await ops.get('/claims/open-count')).body).toEqual({ count: 0 });

    // The claims register lists it with what was asked and settled.
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const report = (await ops.get(`/reports/claims?from=${today}&to=${today}`)).body;
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0]).toMatchObject({
      number: raised.body.number,
      bilty: mine.number,
      customer: 'Patel Traders',
      status: 'Settled',
      claimed: 250_000,
      settled: 200_000,
    });
    expect(report.totals).toMatchObject({ claimed: 250_000, settled: 200_000 });
    expect(
      (await ops.get(`/reports/claims?from=${today}&to=${today}&partyId=${other.id}`)).body.rows,
    ).toHaveLength(0);

    // The customer sees the outcome but not the office's note.
    const seen = (await customer.get('/portal/claims')).body;
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ status: 'SETTLED', settledPaise: 200_000 });
    expect(seen[0]).not.toHaveProperty('investigationNote');

    const actions = (
      await prisma.auditLog.findMany({ where: { entityId: id }, orderBy: { createdAt: 'asc' } })
    ).map((a) => a.action);
    expect(actions).toEqual(['claim.raised', 'claim.investigating', 'claim.settled']);
  });

  it('lets the office raise a claim for the billed customer, and reject it', async () => {
    const b = await bilty(patel);
    expect((await ops.post('/claims', damaged(b.id, { kind: 'LOST' }))).status).toBe(400);
    const made = await ops.post('/claims', damaged(b.id, { kind: 'SHORTAGE', claimedPaise: '' }));
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body).toMatchObject({
      raisedBy: 'OFFICE',
      party: { id: patel.id, name: 'Patel Traders' },
      claimedPaise: null,
      kind: 'SHORTAGE',
    });
    // Left open for three days, it becomes a task for whoever can settle it.
    const tasks = async () =>
      ((await admin.get('/office-tasks?view=all')).body as { title: string }[]).map((t) => t.title);
    expect(await tasks()).not.toContain(`Settle or reject claim ${made.body.number}`);
    await prisma.claim.update({
      where: { id: made.body.id },
      data: { createdAt: new Date(Date.now() - 4 * 24 * 3600_000) },
    });
    expect(await tasks()).toContain(`Settle or reject claim ${made.body.number}`);
    const rejected = await admin.post(`/claims/${made.body.id}/reject`, {
      reason: 'All packages were delivered and signed for',
    });
    expect(rejected.body).toMatchObject({ status: 'REJECTED', settledPaise: null });
    expect(await tasks()).not.toContain(`Settle or reject claim ${made.body.number}`);
    // A claim the office raised for them shows in the customer's portal too.
    const customer = await portalLogin(patel.id, 'asha@patel.test');
    expect((await customer.get('/portal/claims')).body).toHaveLength(1);
  });

  it('takes photos from the customer while open, and shows them on the claim and the bilty', async () => {
    const mine = await bilty(patel);
    const customer = await portalLogin(patel.id, 'asha@patel.test');
    const id = (await customer.post('/portal/claims', damaged(mine.id))).body.id as string;

    // Saved as a Damage photo whatever the form said; no staff names for the customer.
    const added = await upload(customer.token, `/portal/claims/${id}/photos`, {
      category: 'PARCEL',
      caption: 'Crushed corner',
    });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    expect(added.body).toMatchObject({ category: 'DAMAGE', caption: 'Crushed corner' });
    expect(added.body).not.toHaveProperty('takenByName');
    expect((await upload(ops.token, `/claims/${id}/photos`, { category: 'DAMAGE' })).status).toBe(
      201,
    );
    expect((await customer.get(`/portal/claims/${id}/photos`)).body).toHaveLength(2);
    expect((await ops.get(`/claims/${id}/photos`)).body).toHaveLength(2);
    expect((await ops.get(`/photos?biltyId=${mine.id}&category=DAMAGE`)).body).toHaveLength(2);

    // Another customer can't see or add to it.
    const someone = await portalLogin(other.id, 'someone@else.test');
    expect((await someone.get(`/portal/claims/${id}/photos`)).status).toBe(404);
    expect(
      (await upload(someone.token, `/portal/claims/${id}/photos`, { category: 'DAMAGE' })).status,
    ).toBe(404);

    // Once closed, the customer can't add more; the office still can.
    await admin.post(`/claims/${id}/reject`, { reason: 'Packing was not adequate' });
    expect(
      (await upload(customer.token, `/portal/claims/${id}/photos`, { category: 'DAMAGE' })).status,
    ).toBe(400);
    expect((await upload(ops.token, `/claims/${id}/photos`, { category: 'DAMAGE' })).status).toBe(
      201,
    );
  });

  it('tells the customer when their claim is closed, when messages are on', async () => {
    const messages = () =>
      prisma.notificationMessage.findMany({
        where: { recipient: 'CUSTOMER' },
        orderBy: { createdAt: 'asc' },
      });
    // Messages off (the default): nothing is queued.
    const first = (await ops.post('/claims', damaged((await bilty(patel)).id))).body;
    await admin.post(`/claims/${first.id}/reject`, { reason: 'Packing was not adequate' });
    expect(await messages()).toHaveLength(0);

    expect((await admin.put('/settings/notifications', { enabled: true })).status).toBe(200);
    const b = await bilty(patel);
    const c = (await ops.post('/claims', damaged(b.id))).body;
    await ops.post(`/claims/${c.id}/investigate`, { note: 'Asked the agent' });
    expect(await messages()).toHaveLength(0);
    // A refused close sends nothing.
    expect(
      (await ops.post(`/claims/${c.id}/settle`, { settledPaise: 1, note: 'x x' })).status,
    ).toBe(403);
    await admin.post(`/claims/${c.id}/settle`, {
      settledPaise: 150_000,
      note: 'Credit note on next bill',
      creditNote: false,
    });
    const sent = await messages();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ mobile: '9876543210', event: 'CLAIM_SETTLED' });
    expect(sent[0]?.body).toContain(c.number);
    expect(sent[0]?.body).toContain(b.number);
    expect(sent[0]?.body).toContain('Credit note on next bill');
    expect(sent[0]?.body).not.toContain('Asked the agent');

    // No mobile on the customer record: nothing.
    const quiet = await bilty(other);
    const q = (await ops.post('/claims', damaged(quiet.id))).body;
    await admin.post(`/claims/${q.id}/reject`, { reason: 'Not reported at delivery' });
    expect(await messages()).toHaveLength(1);
  });

  it('issues a credit note with GST on the bilty when a claim is settled', async () => {
    const b = await bilty(patel);
    const before = (await ops.get(`/bilties/${b.id}`)).body;
    const c = (await ops.post('/claims', damaged(b.id))).body;
    // More than was charged on the bilty: no credit note that large, and the claim stays open.
    const tooMuch = await admin.post(`/claims/${c.id}/settle`, {
      settledPaise: 200_000,
      note: 'Two cartons',
    });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.message).toMatch(/can be at most/);
    expect((await ops.get(`/claims/${c.id}`)).body.status).toBe('OPEN');

    const settled = await admin.post(`/claims/${c.id}/settle`, {
      settledPaise: 21_000,
      note: 'Two cartons',
    });
    expect(settled.body).toMatchObject({
      status: 'SETTLED',
      settledPaise: 21_000,
      creditNote: { number: expect.stringMatching(/\/CN\//) },
    });
    const note = (await admin.get(`/notes/${settled.body.creditNote.id}`)).body;
    expect(note).toMatchObject({
      kind: 'CREDIT',
      totalPaise: 21_000,
      reason: `Claim ${c.number}: Two cartons`,
    });
    expect(note.taxablePaise + note.totalTaxPaise).toBe(21_000);
    expect(note.totalTaxPaise).toBeGreaterThan(0);
    const after = (await ops.get(`/bilties/${b.id}`)).body;
    expect(after.outstandingPaise).toBe(before.outstandingPaise - 21_000);
    expect(after.notesPaise).toBe(-21_000);
  });

  it('takes a complaint from the tracking page, with the bilty number and a matching mobile', async () => {
    const made = await ops.post('/bilties', {
      branchId,
      mode: 'RAIL',
      biltyDate: '2026-11-13',
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      consignor: { partyId: patel.id, name: patel.name, mobile: '9876543210' },
      consignee: { name: 'Receiver', mobile: '9830000001' },
      packages: 3,
      actualWeightGrams: 30_000,
      chargeableWeightGrams: 30_000,
      rateBasis: 'FIXED',
      fixedAmountPaise: 60_000,
      paymentType: 'TO_PAY',
      deliveryType: 'STATION',
      riskType: 'OWNER',
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const b = made.body as { id: string; number: string };
    const complain = (body: Record<string, unknown>) =>
      request(app.getHttpServer())
        .post('/public/claims/naad')
        .send({
          number: b.number,
          kind: 'DAMAGE',
          description: 'Two cartons arrived crushed and wet.',
          ...body,
        });
    const track = (mobile: string) =>
      request(app.getHttpServer()).post('/public/track/naad').send({ number: b.number, mobile });

    // A wrong mobile gets the same answer as tracking, so numbers can't be guessed.
    const wrong = await complain({ mobile: '9000000000' });
    expect(wrong.status).toBe(404);
    expect(wrong.body.message).toBe((await track('9000000000')).body.message);
    expect((await complain({ mobile: '9830000001', description: 'bad' })).status).toBe(400);

    // The receiver complains; it goes on the receiver's customer record (made at booking).
    const raised = await complain({ mobile: '9830000001', name: 'Ravi', claimedPaise: 50_000 });
    expect(raised.status, JSON.stringify(raised.body)).toBe(201);
    expect(raised.body).toMatchObject({
      number: expect.stringMatching(/\/CLM\//),
      kind: 'DAMAGE',
      status: 'OPEN',
      resolution: null,
    });
    expect(Object.keys(raised.body)).not.toContain('description');
    const claim = (await ops.get('/claims')).body[0];
    expect(claim).toMatchObject({
      raisedBy: 'CUSTOMER',
      raisedByName: 'Ravi (tracking page)',
      party: { name: 'Receiver' },
      claimedPaise: 50_000,
    });
    expect(
      await prisma.auditLog.count({ where: { action: 'claim.raised', actorUserId: null } }),
    ).toBe(1);

    // One open complaint per parcel; tracking shows it, without the office's notes.
    expect((await complain({ mobile: '9876543210' })).body.message).toMatch(/already an open/);
    await ops.post(`/claims/${claim.id}/investigate`, { note: 'Asked the agent' });
    const shown = (await track('9876543210')).body.claims;
    expect(shown).toEqual([
      expect.objectContaining({ number: raised.body.number, status: 'INVESTIGATING' }),
    ]);
    expect(JSON.stringify(shown)).not.toMatch(/Asked the agent|Ravi/);
  });
});
