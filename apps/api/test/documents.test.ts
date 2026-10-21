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
let other: Client;

const PDF = Buffer.from('%PDF-1.7\n% made up for a test\n');
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(50, 2),
]);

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
  ops = await loginAs(app, prisma, naad, ['OPS']);
  other = await loginAs(app, prisma, partner, ['ADMIN']);
});

function upload(
  as: Client,
  path: string,
  file: Buffer,
  name: string,
  fields: Record<string, string>,
) {
  let req = request(app.getHttpServer())
    .post(path)
    .set('Authorization', `Bearer ${as.token}`)
    .attach('file', file, name);
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  return req;
}

describe('documents', () => {
  it('keeps KYC documents on a customer, private to the company', async () => {
    const party = (await admin.post('/parties', { name: 'Big Buyer' })).body;
    const fields = { ownerType: 'PARTY', ownerId: party.id, kind: 'PAN', number: 'ABCDE1234F' };
    const made = await upload(admin, '/documents', PDF, 'pan card.pdf', fields);
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body).toMatchObject({
      kind: 'PAN',
      number: 'ABCDE1234F',
      contentType: 'application/pdf',
      fileName: 'pan card.pdf',
    });
    // The link opens the file.
    const file = await request(app.getHttpServer()).get(`/public/files/${made.body.url.slice(3)}`);
    expect(file.headers['content-type']).toBe('application/pdf');

    // Only PDFs and images; another company can neither add nor see.
    expect((await upload(admin, '/documents', Buffer.from('MZ exe'), 'x.pdf', fields)).status).toBe(
      400,
    );
    expect((await upload(other, '/documents', PDF, 'p.pdf', fields)).status).toBe(404);
    expect((await other.get(`/documents?ownerType=PARTY&ownerId=${party.id}`)).status).toBe(200);
    expect((await other.get(`/documents?ownerType=PARTY&ownerId=${party.id}`)).body).toEqual([]);
    expect(
      (await admin.get(`/documents?ownerType=PARTY&ownerId=${party.id}`)).body.map(
        (d: { id: string }) => d.id,
      ),
    ).toEqual([made.body.id]);

    // Removal needs a reason; it leaves the list but stays on record.
    expect(
      (await admin.post(`/documents/${made.body.id}/remove`, { reason: 'Old PAN' })).status,
    ).toBe(204);
    expect((await admin.get(`/documents?ownerType=PARTY&ownerId=${party.id}`)).body).toEqual([]);
    expect(await prisma.document.count()).toBe(1);
  });

  it('keeps agent documents under masters, and limits removing others’ documents', async () => {
    const agent = (
      await admin.post('/agents', { name: 'HWH Agent', phone: '9999999999', stationIds: [] })
    ).body;
    const cheque = await upload(admin, '/documents', PNG, 'cheque.png', {
      ownerType: 'AGENT',
      ownerId: agent.id,
      kind: 'CANCELLED_CHEQUE',
    });
    expect(cheque.status, JSON.stringify(cheque.body)).toBe(201);
    expect(cheque.body.ownerType).toBe('AGENT');

    // Ops edits customers but has no full access: it can't remove someone else's document.
    const party = (await admin.post('/parties', { name: 'Big Buyer' })).body;
    const gst = (
      await upload(admin, '/documents', PDF, 'gst.pdf', {
        ownerType: 'PARTY',
        ownerId: party.id,
        kind: 'GST_CERTIFICATE',
      })
    ).body;
    expect((await ops.post(`/documents/${gst.id}/remove`, { reason: 'Wrong one' })).status).toBe(
      403,
    );
    // But it can remove what it added itself, the same day.
    const mine = (
      await upload(ops, '/documents', PDF, 'id.pdf', {
        ownerType: 'PARTY',
        ownerId: party.id,
        kind: 'ID_PROOF',
      })
    ).body;
    expect((await ops.post(`/documents/${mine.id}/remove`, { reason: 'Unmasked' })).status).toBe(
      204,
    );
  });
});

describe('logo and letterhead', () => {
  it('uploads a logo shown through a link, and can stop using it', async () => {
    expect((await admin.get('/settings/company')).body.logoUrl).toBeNull();
    expect((await upload(ops, '/settings/logo/upload', PNG, 'logo.png', {})).status).toBe(403);
    expect((await upload(admin, '/settings/logo/upload', PDF, 'logo.pdf', {})).status).toBe(400);
    const set = await upload(admin, '/settings/logo/upload', PNG, 'logo.png', {});
    expect(set.status, JSON.stringify(set.body)).toBe(201);
    expect(set.body.logoUrl).toMatch(/^\/f\//);
    expect((await admin.get('/settings/company')).body.logoUrl).toMatch(/^\/f\//);
    expect((await admin.post('/settings/letterhead/remove')).body.letterheadUrl).toBeNull();
    expect((await admin.post('/settings/logo/remove')).body.logoUrl).toBeNull();
    expect((await upload(admin, '/settings/banner/upload', PNG, 'x.png', {})).status).toBe(404);
  });
});
