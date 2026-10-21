import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase, roleIds } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Client;
let ops: Client;
let branchId: string;
let st: Record<string, string>;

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
});

async function bilty() {
  const res = await ops.post('/bilties', {
    branchId,
    mode: 'RAIL',
    biltyDate: '2026-10-22',
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    consignor: { name: 'Sender' },
    consignee: { name: 'Receiver', mobile: '9830000001' },
    packages: 2,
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

const loadInput = (extra: Record<string, unknown> = {}) => ({
  branchId,
  originStationId: st.RJT,
  destinationStationId: st.HWH,
  trainNumber: '22957',
  ...extra,
});

describe('workflow rules', () => {
  it('stops a step until its check holds, with the company’s message', async () => {
    // Only settings editors make rules; formulas are checked.
    expect(
      (
        await ops.post('/workflow/rules', {
          name: 'Test rule',
          toStatus: 'HANDED_TO_RAIL',
          require: "pwb_number != ''",
          message: 'm',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await admin.post('/workflow/rules', {
          name: 'Test rule',
          toStatus: 'HANDED_TO_RAIL',
          require: "pwb != ''",
          message: 'm',
        })
      ).body.message,
    ).toMatch(/Unknown field: pwb/);
    const rule = await admin.post('/workflow/rules', {
      name: 'PWB before loading',
      toStatus: 'HANDED_TO_RAIL',
      when: "mode = 'RAIL'",
      require: "pwb_number != ''",
      message: 'Loaded needs the PWB number',
    });
    expect(rule.status, JSON.stringify(rule.body)).toBe(201);

    const b = await bilty();
    const load = (await ops.post('/loads', loadInput())).body;
    await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [b.id] });
    const refused = await ops.post(`/loads/${load.id}/loaded`, {
      reportedBy: 'Leaseholder by phone',
    });
    expect(refused.status).toBe(400);
    expect(refused.body.message).toBe(`${b.number}: Loaded needs the PWB number`);
    // Nothing changed: the whole step was rolled back.
    expect((await ops.get(`/bilties/${b.id}`)).body.status).toBe('MANIFESTED');

    await ops.put(`/loads/${load.id}`, loadInput({ pwbNumber: 'PWB-123' }));
    expect(
      (await ops.post(`/loads/${load.id}/loaded`, { reportedBy: 'Leaseholder by phone' })).status,
    ).toBe(200);
    expect((await ops.get(`/bilties/${b.id}`)).body.status).toBe('HANDED_TO_RAIL');

    // Switched off, a rule stops applying.
    await admin.put(`/workflow/rules/${rule.body.id}`, { ...rule.body, isActive: false });
    expect((await admin.get('/workflow/rules')).body[0].isActive).toBe(false);
  });

  it('needs the checklist ticked and the right role', async () => {
    const roles = await roleIds(admin);
    const seal = (
      await admin.post('/workflow/rules', {
        name: 'Seal check',
        toStatus: 'RECEIVED_AT_DESTINATION',
        checklist: ['Seal intact', 'Count matches the manifest'],
      })
    ).body;
    await admin.post('/workflow/rules', {
      name: 'Admins deliver',
      toStatus: 'DELIVERED',
      roleIds: [roles.ADMIN],
    });
    // Checklists can't go on steps without a screen to tick them.
    expect(
      (
        await admin.post('/workflow/rules', {
          name: 'Test rule',
          toStatus: 'CANCELLED',
          checklist: ['a'],
        })
      ).status,
    ).toBe(400);

    const b = await bilty();
    const load = (await ops.post('/loads', loadInput())).body;
    await ops.post(`/loads/${load.id}/bilties`, { biltyIds: [b.id] });
    await ops.post(`/loads/${load.id}/loaded`, { reportedBy: 'Leaseholder' });
    await ops.post(`/loads/${load.id}/arrived`, {});

    const lists = (await ops.get('/workflow-checklists?status=RECEIVED_AT_DESTINATION')).body;
    expect(lists).toEqual([
      { ruleId: seal.id, name: 'Seal check', items: ['Seal intact', 'Count matches the manifest'] },
    ]);
    expect(
      (await ops.post(`/loads/${load.id}/receive`, { confirmed: [`${seal.id}:0`] })).body.message,
    ).toMatch(/tick the checklist/);
    expect(
      (await ops.post(`/loads/${load.id}/receive`, { confirmed: [`${seal.id}:0`, `${seal.id}:1`] }))
        .status,
    ).toBe(200);

    // Ops's role may not deliver; an admin may.
    expect(
      (await ops.post(`/bilties/${b.id}/deliver`, { receiverName: 'R' })).body.message,
    ).toMatch(/your role/);
    expect((await admin.post(`/bilties/${b.id}/deliver`, { receiverName: 'R' })).status).toBe(204);
  });

  it('records the company’s own sub-steps once per status', async () => {
    const packed = (
      await admin.post('/workflow/steps', { status: 'LR_GENERATED', name: 'Packed', sortOrder: 1 })
    ).body;
    const weighed = (await admin.post('/workflow/steps', { status: 'IN_TRANSIT', name: 'Weighed' }))
      .body;
    expect(
      (await admin.post('/workflow/steps', { status: 'LR_GENERATED', name: 'Packed' })).status,
    ).toBe(400);
    expect((await ops.get('/workflow/steps')).body.map((s: { name: string }) => s.name)).toEqual([
      'Packed',
      'Weighed',
    ]);

    const b = await bilty();
    expect((await ops.post(`/bilties/${b.id}/steps`, { stepId: packed.id })).status).toBe(204);
    expect((await ops.post(`/bilties/${b.id}/steps`, { stepId: packed.id })).body.message).toMatch(
      /already done/,
    );
    expect((await ops.post(`/bilties/${b.id}/steps`, { stepId: weighed.id })).status).toBe(400);
    const events = (await ops.get(`/bilties/${b.id}/events`)).body;
    expect(events.at(-1)).toMatchObject({ label: 'Packed', toStatus: 'LR_GENERATED' });
  });
});
