import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

let app: NestExpressApplication;
let prisma: PrismaService;
type Client = Awaited<ReturnType<typeof loginAs>>;
let admin: Client;
let ops: Client;
let other: Client;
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
  const partner = await prisma.tenant.create({ data: { slug: 'partner', name: 'Partner' } });
  admin = await loginAs(app, prisma, naad, ['ADMIN']);
  other = await loginAs(app, prisma, partner, ['ADMIN']);
  ops = await loginAs(app, prisma, naad, ['OPS']);
  branchId = (
    await admin.post('/branches', { code: 'RJT', name: 'Rajkot', city: 'Rajkot', stateCode: '24' })
  ).body.id;
  st = {};
  for (const code of ['RJT', 'HWH'])
    st[code] = (await admin.post('/stations', { code, name: code, cityName: code })).body.id;
  await admin.post('/rates', {
    originStationId: st.RJT,
    destinationStationId: st.HWH,
    ratePerKgPaise: 2000,
  });
});

async function bilty() {
  return (
    await admin.post('/bilties', {
      branchId,
      mode: 'RAIL',
      biltyDate: '2026-10-21',
      originStationId: st.RJT,
      destinationStationId: st.HWH,
      consignor: { name: 'Sender', mobile: '9876500001' },
      consignee: { name: 'Receiver', mobile: '9830000001' },
      packages: 2,
      actualWeightGrams: 10_000,
      chargeableWeightGrams: 10_000,
      rateBasis: 'PER_KG',
      paymentType: 'TO_PAY',
      deliveryType: 'STATION',
      riskType: 'OWNER',
    })
  ).body as { id: string; number: string };
}

// The smallest real JPEG and PNG headers are enough: the API checks the bytes, not the name.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
const NOT_AN_IMAGE = Buffer.from('%PDF-1.7 pretend');

function upload(as: Client, path: string, file: Buffer, fields: Record<string, string>) {
  let req = request(app.getHttpServer())
    .post(path)
    .set('Authorization', `Bearer ${as.token}`)
    .attach('file', file, 'photo.jpg');
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  return req;
}

describe('photos', () => {
  it('adds photos to a bilty and shows them through short-lived links only', async () => {
    const b = await bilty();
    const made = await upload(ops, `/bilties/${b.id}/photos`, JPEG, {
      category: 'PARCEL',
      caption: 'Two cartons, sealed',
      width: '1600',
      height: '1200',
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body).toMatchObject({
      category: 'PARCEL',
      caption: 'Two cartons, sealed',
      bilty: { id: b.id, number: b.number },
      width: 1600,
    });
    // The link opens the file; a changed link does not.
    const url = made.body.url as string;
    expect(url).toMatch(/^\/f\//);
    const token = url.slice(3);
    const file = await request(app.getHttpServer()).get(`/public/files/${token}`);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('image/jpeg');
    expect(Buffer.compare(file.body, JPEG)).toBe(0);
    expect(
      (await request(app.getHttpServer()).get(`/public/files/${token.slice(0, -2)}xx`)).status,
    ).toBe(404);

    // Only images; a category is required.
    expect(
      (await upload(ops, `/bilties/${b.id}/photos`, NOT_AN_IMAGE, { category: 'PARCEL' })).status,
    ).toBe(400);
    expect((await upload(ops, `/bilties/${b.id}/photos`, JPEG, {})).status).toBe(400);
    // Another company can't add to or see this bilty's photos.
    expect(
      (await upload(other, `/bilties/${b.id}/photos`, JPEG, { category: 'PARCEL' })).status,
    ).toBe(404);
    expect((await other.get(`/photos?biltyId=${b.id}`)).body).toEqual([]);

    const list = await admin.get(`/photos?biltyId=${b.id}`);
    expect(list.body.map((p: { id: string }) => p.id)).toEqual([made.body.id]);
    expect((await admin.get(`/photos?q=${b.number.slice(-4)}`)).body).toHaveLength(1);
    expect((await admin.get('/photos?category=DAMAGE')).body).toHaveLength(0);
  });

  it('lets the person who added a photo remove it the same day, otherwise full access', async () => {
    const b = await bilty();
    const mine = (await upload(admin, `/bilties/${b.id}/photos`, JPEG, { category: 'DAMAGE' }))
      .body;
    // Ops did not add it and has no full access to bilties.
    expect((await ops.post(`/photos/${mine.id}/remove`, { reason: 'Blurred' })).status).toBe(403);
    const opsPhoto = (await upload(ops, `/bilties/${b.id}/photos`, JPEG, { category: 'OTHER' }))
      .body;
    expect(
      (await ops.post(`/photos/${opsPhoto.id}/remove`, { reason: 'Wrong bilty' })).status,
    ).toBe(200);
    expect(
      (await admin.post(`/photos/${mine.id}/remove`, { reason: 'Blurred' })).body.removedAt,
    ).not.toBeNull();
    // Removed photos leave the gallery but stay on record.
    expect((await admin.get(`/photos?biltyId=${b.id}`)).body).toEqual([]);
    expect(await prisma.photo.count()).toBe(2);
  });

  it('adds load photos, and a shared load link carries them', async () => {
    const load = (await admin.post('/loads', { branchId, originStationId: st.RJT })).body;
    const made = await upload(ops, `/loads/${load.id}/photos`, JPEG, { category: 'LOADING' });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body.load).toMatchObject({ id: load.id });

    const link = (await admin.post('/share-links', { kind: 'LOAD', id: load.id, days: 7 })).body;
    const seen = await request(app.getHttpServer()).get(`/public/share/${link.token}`);
    expect(seen.status, JSON.stringify(seen.body)).toBe(200);
    expect(seen.body.photos).toEqual([
      expect.objectContaining({ id: made.body.id, category: 'LOADING' }),
    ]);
    // Staff names don't leave the company.
    expect(seen.body.photos[0].takenByName).toBeUndefined();
  });
});
