import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase, roleIds } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let ops: Client;
let admin: Client;
let branchId: string;
let st: Record<string, string>;
let holderId: string;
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
  ops = await loginAs(app, prisma, naad, ['OPS']);
  branchId = (
    await admin.post('/branches', { code: 'RJT', name: 'Rajkot', city: 'Rajkot', stateCode: '24' })
  ).body.id;
  st = {};
  for (const code of ['RJT', 'HWH'])
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
  holderId = (
    await admin.post('/leaseholders', {
      name: 'Shree Leasing',
      source: 'IREPS',
      phone: '9800000001',
    })
  ).body.id;
  agentId = (
    await admin.post('/agents', { name: 'RJT Agent', phone: '9800000002', stationIds: [st.RJT] })
  ).body.id;
});

const open = (token: string) => request(app.getHttpServer()).get(`/public/share/${token}`);

const asked = (extra: Record<string, unknown> = {}) => ({
  source: 'PHONE',
  mode: 'RAIL',
  originStationId: st.RJT,
  destinationStationId: st.HWH,
  customerName: 'Patel Traders',
  customerMobile: '9876543210',
  packages: 6,
  weightGrams: 80_000,
  goods: 'Brass fittings',
  pickup: true,
  pickupAddress: '12 Industrial Estate, Rajkot',
  wantedBy: '2026-11-15',
  ...extra,
});

const biltyFrom = (requirementId: string) =>
  ops.post('/bilties', {
    branchId,
    mode: 'RAIL',
    biltyDate: '2026-11-13',
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    consignor: { name: 'Patel Traders', mobile: '9876543210' },
    consignee: { name: 'Receiver' },
    packages: 6,
    actualWeightGrams: 80_000,
    chargeableWeightGrams: 80_000,
    rateBasis: 'FIXED',
    fixedAmountPaise: 160_000,
    paymentType: 'PAID',
    deliveryType: 'STATION',
    riskType: 'OWNER',
    requirementId,
  });

const openTasks = async () =>
  ((await ops.get('/office-tasks?view=all')).body as { title: string }[]).map((t) => t.title);

describe('requirements', () => {
  it('lands with the office, goes to a leaseholder or agent, and ends as a bilty', async () => {
    expect((await ops.post('/requirements', asked({ originStationId: null }))).status).toBe(400);
    const made = await ops.post('/requirements', asked());
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const r = made.body;
    expect(r).toMatchObject({ status: 'NEW', route: 'RJT → HWH', assignee: null });
    expect(r.number).toMatch(/\/REQ\/\d{2}-\d{2}\/0001$/);
    // The menu badge counts it while it waits.
    expect((await ops.get('/requirements/new-count')).body).toEqual({ count: 1 });
    // Someone in the office is told to take it.
    expect(await openTasks()).toContain(`Assign requirement ${r.number}`);
    // Nothing to share until it is assigned.
    expect((await ops.post('/share-links', { kind: 'REQUIREMENT', id: r.id })).status).toBe(400);

    // To the leaseholder, without the customer.
    let res = await ops.post(`/requirements/${r.id}/assign`, {
      assigneeType: 'LEASEHOLDER',
      assigneeId: holderId,
      note: 'Space on 22957?',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({
      status: 'ASSIGNED',
      shareContact: false,
      assignee: { type: 'LEASEHOLDER', name: 'Shree Leasing', mobile: '9800000001' },
    });
    expect(await openTasks()).not.toContain(`Assign requirement ${r.number}`);
    const link = (await ops.post('/share-links', { kind: 'REQUIREMENT', id: r.id })).body;
    let sheet = (await open(link.token)).body;
    expect(sheet.requirementSheet).toMatchObject({
      number: r.number,
      from: 'RJT · RJT',
      to: 'HWH · HWH',
      packages: 6,
      weightGrams: 80_000,
      goods: 'Brass fittings',
      pickup: true,
      wantedBy: '2026-11-15',
      assigneeName: 'Shree Leasing',
      note: 'Space on 22957?',
      customer: null,
    });
    const raw = JSON.stringify(sheet);
    for (const secret of ['Patel', '9876543210', 'Industrial Estate']) {
      expect(raw).not.toContain(secret);
    }

    // Moved to the agent doing the pickup, who needs the customer.
    await ops.post(`/requirements/${r.id}/assign`, {
      assigneeType: 'AGENT',
      assigneeId: agentId,
      shareContact: true,
    });
    sheet = (await open(link.token)).body;
    expect(sheet.requirementSheet).toMatchObject({
      assigneeName: 'RJT Agent',
      customer: {
        name: 'Patel Traders',
        mobile: '9876543210',
        pickupAddress: '12 Industrial Estate, Rajkot',
      },
    });

    // Taken back: the link stops; given again, then booked.
    expect((await ops.post(`/requirements/${r.id}/release`)).body.status).toBe('NEW');
    expect((await ops.get('/requirements/new-count')).body).toEqual({ count: 1 });
    expect((await open(link.token)).status).toBe(404);
    await ops.post(`/requirements/${r.id}/assign`, { assigneeType: 'AGENT', assigneeId: agentId });
    const bilty = await biltyFrom(r.id);
    expect(bilty.status, JSON.stringify(bilty.body)).toBe(201);
    res = await ops.get(`/requirements/${r.id}`);
    expect(res.body).toMatchObject({
      status: 'BOOKED',
      bilty: { id: bilty.body.id, number: bilty.body.number },
    });

    // Once only: a second bilty from it is refused and not made.
    expect((await biltyFrom(r.id)).status).toBe(400);
    expect(await prisma.bilty.count()).toBe(1);
    expect((await ops.post(`/requirements/${r.id}/decline`, { reason: 'Too late' })).status).toBe(
      400,
    );
    expect((await ops.put(`/requirements/${r.id}`, asked())).status).toBe(400);

    const actions = (
      await prisma.auditLog.findMany({ where: { entityId: r.id }, orderBy: { createdAt: 'asc' } })
    ).map((a) => a.action);
    expect(actions.filter((a) => a.startsWith('requirement.'))).toEqual([
      'requirement.created',
      'requirement.assigned',
      'requirement.assigned',
      'requirement.released',
      'requirement.assigned',
      'requirement.booked',
    ]);

    // The office reads the same story in plain words.
    const story = (await ops.get(`/requirements/${r.id}/history`)).body.map(
      (h: { what: string }) => h.what,
    );
    expect(story).toEqual([
      'Taken down',
      'Given to Shree Leasing',
      'Private link made to send',
      'Moved from Shree Leasing to RJT Agent',
      'Taken back',
      'Given to RJT Agent',
      `Booked as bilty ${bilty.body.number}`,
    ]);
  });

  it('declines with a reason, and can be reopened', async () => {
    const r = (await ops.post('/requirements', asked({ pickup: false, pickupAddress: '' }))).body;
    expect((await ops.post(`/requirements/${r.id}/decline`, { reason: '' })).status).toBe(400);
    const declined = await ops.post(`/requirements/${r.id}/decline`, {
      reason: 'No space this week',
    });
    expect(declined.body).toMatchObject({
      status: 'DECLINED',
      declineReason: 'No space this week',
    });
    expect(
      (
        await ops.post(`/requirements/${r.id}/assign`, {
          assigneeType: 'AGENT',
          assigneeId: agentId,
        })
      ).status,
    ).toBe(400);
    expect((await biltyFrom(r.id)).status).toBe(400);
    expect((await ops.post(`/requirements/${r.id}/reopen`)).body).toMatchObject({
      status: 'NEW',
      declineReason: null,
    });
    expect((await ops.get('/requirements?status=NEW')).body).toHaveLength(1);
    expect((await ops.get('/requirements?status=DECLINED')).body).toHaveLength(0);

    // Found by customer, number or mobile however it is typed, and by where it came from.
    const found = async (q: string) =>
      (await ops.get(`/requirements?${q}`)).body.map((x: { id: string }) => x.id);
    expect(await found('search=patel')).toEqual([r.id]);
    expect(await found(`search=${encodeURIComponent(r.number.toLowerCase())}`)).toEqual([r.id]);
    expect(await found(`search=${encodeURIComponent('+91 98765 43210')}`)).toEqual([r.id]);
    expect(await found('search=brass')).toEqual([r.id]);
    expect(await found('search=nobody')).toEqual([]);
    expect(await found('source=PHONE')).toEqual([r.id]);
    expect(await found('source=WEBSITE')).toEqual([]);
  });

  it('links to a customer from the address book', async () => {
    const partyId = (await admin.post('/parties', { name: 'Patel Traders', mobile: '9876543210' }))
      .body.id;
    expect(
      (await ops.post('/requirements', asked({ partyId: '00000000-0000-4000-8000-000000000000' })))
        .status,
    ).toBe(404);
    const r = (await ops.post('/requirements', asked({ partyId }))).body;
    expect(r.partyId).toBe(partyId);
    // The customer's page and portal list it with their own requests.
    expect(
      (await ops.get(`/parties/${partyId}/requests`)).body.map((x: { id: string }) => x.id),
    ).toEqual([r.id]);
    // An edit that doesn't mention the customer keeps the link; an empty one removes it.
    expect((await ops.put(`/requirements/${r.id}`, asked({ goods: 'Brass' }))).body.partyId).toBe(
      partyId,
    );
    expect((await ops.put(`/requirements/${r.id}`, asked({ partyId: '' }))).body.partyId).toBe(
      null,
    );
  });

  it('tells the leaseholder about new work, when messages are on', async () => {
    const r = (await ops.post('/requirements', asked())).body;
    const messages = () =>
      prisma.notificationMessage.findMany({ where: { recipient: 'LEASEHOLDER' } });

    // Messages off (the default): nothing is queued.
    await ops.post(`/requirements/${r.id}/assign`, {
      assigneeType: 'LEASEHOLDER',
      assigneeId: holderId,
    });
    expect(await messages()).toHaveLength(0);

    expect((await admin.put('/settings/notifications', { enabled: true })).status).toBe(200);
    await ops.post(`/requirements/${r.id}/assign`, {
      assigneeType: 'LEASEHOLDER',
      assigneeId: holderId,
    });
    let sent = await messages();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      mobile: '9800000001',
      event: 'LEASEHOLDER_WORK',
      biltyId: null,
    });
    expect(sent[0]?.body).toContain(r.number);
    expect(sent[0]?.body).toContain('RJT → HWH');
    // Never the customer.
    for (const secret of ['Patel', '9876543210', 'Industrial Estate']) {
      expect(sent[0]?.body).not.toContain(secret);
    }

    // To an agent: not this message. Back to the leaseholder: a new one.
    await ops.post(`/requirements/${r.id}/assign`, { assigneeType: 'AGENT', assigneeId: agentId });
    expect(await messages()).toHaveLength(1);
    await ops.post(`/requirements/${r.id}/assign`, {
      assigneeType: 'LEASEHOLDER',
      assigneeId: holderId,
    });
    sent = await messages();
    expect(sent).toHaveLength(2);
    // The agent got their own message too, pointing at their work page.
    const toAgent = await prisma.notificationMessage.findMany({ where: { recipient: 'AGENT' } });
    expect(toAgent).toHaveLength(1);
    expect(toAgent[0]).toMatchObject({ mobile: '9800000002', event: 'AGENT_WORK' });
  });

  it('lets an agent see and answer the work given to them', async () => {
    const roles = await roleIds(admin);
    const password = 'agent-test-password-1';
    expect(
      (
        await admin.post('/users', {
          name: 'RJT Agent Login',
          email: 'rjt@naad.example',
          accessRoleId: roles.AGENT,
          agentId,
          password,
        })
      ).status,
    ).toBe(201);
    const token = (
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ tenantSlug: 'naad', email: 'rjt@naad.example', password })
    ).body.accessToken as string;
    const as = {
      get: (p: string) =>
        request(app.getHttpServer()).get(p).set('Authorization', `Bearer ${token}`),
      post: (p: string, body: object) =>
        request(app.getHttpServer()).post(p).set('Authorization', `Bearer ${token}`).send(body),
    };

    const pickup = (await ops.post('/requirements', asked())).body;
    const other = (await ops.post('/requirements', asked())).body;
    await ops.post(`/requirements/${pickup.id}/assign`, {
      assigneeType: 'AGENT',
      assigneeId: agentId,
      shareContact: true,
    });
    await ops.post(`/requirements/${other.id}/assign`, {
      assigneeType: 'LEASEHOLDER',
      assigneeId: holderId,
    });

    // Only theirs, with the customer because the office shared it for the pickup.
    const { company, work } = (await as.get('/agent/work')).body;
    expect(company.name).toBeTruthy();
    expect(work).toHaveLength(1);
    expect(work[0]).toMatchObject({
      id: pickup.id,
      accepted: false,
      customer: { name: 'Patel Traders', pickupAddress: '12 Industrial Estate, Rajkot' },
    });

    expect((await as.post(`/agent/work/${pickup.id}/respond`, { accept: true })).status).toBe(204);
    expect((await ops.get(`/requirements/${pickup.id}`)).body.assigneeResponse).toBe('ACCEPTED');
    // Not someone else's.
    expect((await as.post(`/agent/work/${other.id}/respond`, { accept: true })).status).toBe(404);
    // Office staff aren't agents.
    expect((await ops.get('/agent/work')).status).toBe(403);
  });
});
