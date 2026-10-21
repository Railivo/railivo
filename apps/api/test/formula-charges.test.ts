import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Client;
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
  branchId = (
    await admin.post('/branches', { code: 'RJT', name: 'Rajkot', city: 'Rajkot', stateCode: '24' })
  ).body.id;
  st = {};
  for (const code of ['RJT', 'HWH'])
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
});

const booking = (extra: Record<string, unknown> = {}) => ({
  branchId,
  mode: 'RAIL',
  biltyDate: '2026-10-22',
  originStationId: st.RJT,
  destinationStationId: st.HWH,
  consignor: { name: 'Sender' },
  consignee: { name: 'Receiver' },
  packages: 4,
  actualWeightGrams: 20_000,
  chargeableWeightGrams: 20_000,
  rateBasis: 'FIXED',
  fixedAmountPaise: 100_000,
  declaredValuePaise: 1_000_000,
  paymentType: 'PAID',
  deliveryType: 'STATION',
  riskType: 'OWNER',
  ...extra,
});

describe('formula charges', () => {
  it('checks formulas when a charge type is saved', async () => {
    expect(
      (await admin.post('/settings/charge-types', { name: 'Bad', formula: '5 * pkgs' })).body
        .issues?.[0]?.message ?? '',
    ).toMatch(/Unknown field: pkgs/);
    expect(
      (
        await admin.post('/settings/charge-types', {
          name: 'Odd',
          defaultAmountPaise: 100,
          applyWhen: "mode = 'AIR'",
        })
      ).status,
    ).toBe(400);
  });

  it('works out charges on a bilty, adds and drops automatic ones, and keeps allowed changes', async () => {
    const hamali = (
      await admin.post('/settings/charge-types', {
        name: 'Hamali',
        formula: '5 * packages',
        autoApply: true,
      })
    ).body;
    const insurance = (
      await admin.post('/settings/charge-types', {
        name: 'Insurance',
        formula: 'declared_value * 0.002',
        minAmountPaise: 5_000,
        allowOverride: false,
      })
    ).body;
    await admin.post('/settings/charge-types', {
      name: 'Door delivery',
      defaultAmountPaise: 10_000,
      autoApply: true,
      applyWhen: "delivery_type = 'DOOR'",
    });
    expect(hamali.formula).toBe('5 * packages');

    // Insurance is added by hand with any amount; the API works it out.
    const made = await admin.post(
      '/bilties',
      booking({ charges: [{ chargeTypeId: insurance.id, name: 'Insurance', amountPaise: 1 }] }),
    );
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const names = (b: { charges: { name: string; amountPaise: number }[] }) =>
      b.charges.map((c) => [c.name, c.amountPaise]);
    // ₹10,000 × 0.2% = ₹20, raised to the ₹50 minimum; hamali 4 × ₹5 = ₹20, added by itself.
    expect(names(made.body)).toEqual([
      ['Insurance', 5_000],
      ['Hamali', 2_000],
    ]);
    expect(made.body.totals.subtotalPaise).toBe(100_000 + 5_000 + 2_000);

    // Door delivery with 6 packages: door charge added, hamali follows.
    const door = await admin.put(
      `/bilties/${made.body.id}`,
      booking({
        packages: 6,
        deliveryType: 'DOOR',
        deliveryAddress: 'Salt Lake, Kolkata',
        charges: made.body.charges,
      }),
    );
    expect(door.status, JSON.stringify(door.body)).toBe(200);
    expect(names(door.body)).toEqual([
      ['Insurance', 5_000],
      ['Hamali', 3_000],
      ['Door delivery', 10_000],
    ]);

    // Hamali may be changed by hand; insurance may not.
    const changed = door.body.charges.map((c: { name: string; amountPaise: number }) =>
      c.name === 'Hamali' || c.name === 'Insurance'
        ? { ...c, amountPaise: 1_500, overridden: true }
        : c,
    );
    const kept = await admin.put(
      `/bilties/${made.body.id}`,
      booking({
        packages: 6,
        deliveryType: 'DOOR',
        deliveryAddress: 'Salt Lake, Kolkata',
        charges: changed,
      }),
    );
    expect(names(kept.body)).toEqual([
      ['Insurance', 5_000],
      ['Hamali', 1_500],
      ['Door delivery', 10_000],
    ]);
    expect(kept.body.charges.find((c: { name: string }) => c.name === 'Hamali').overridden).toBe(
      true,
    );

    // Back to the station: the door charge drops off.
    const station = await admin.put(
      `/bilties/${made.body.id}`,
      booking({ packages: 6, charges: kept.body.charges }),
    );
    expect(names(station.body).map((n: unknown[]) => n[0])).toEqual(['Insurance', 'Hamali']);
  });
});
