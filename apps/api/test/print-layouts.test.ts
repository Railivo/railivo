import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Client;
let ops: Client;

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
});

describe('print designer', () => {
  it('starts with the standard prints, and saves a company’s design with an audit', async () => {
    const start = (await ops.get('/settings/print-layouts')).body;
    expect(start.bilty.labels.lrNumber).toBe('L.R. No.');
    expect(start.manifest.title).toBe('Loading manifest');

    const design = {
      bilty: {
        sections: [
          { key: 'parties', show: true },
          { key: 'route', show: false },
          { key: 'goods', show: false },
        ],
        labels: { lrNumber: 'G.R. No.' },
        hide: ['qr'],
        note: 'Claims within 7 days only.',
        copiesPerPage: 2,
      },
      manifest: {
        title: 'Challan',
        columns: [{ key: 'dispatch', show: true }],
        signatures: ['Loader'],
      },
    };
    // Only settings editors change it.
    expect((await ops.put('/settings/print-layouts', design)).status).toBe(403);
    const saved = await admin.put('/settings/print-layouts', design);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.bilty.sections.slice(0, 3)).toEqual([
      { key: 'parties', show: true },
      { key: 'route', show: false },
      // Goods, charges and GST can't be left off.
      { key: 'goods', show: true },
    ]);
    expect(saved.body.bilty.labels.lrNumber).toBe('G.R. No.');
    expect(saved.body.bilty.copiesPerPage).toBe(2);
    expect(saved.body.manifest.columns[0]).toEqual({
      key: 'dispatch',
      label: 'Hub dispatch',
      show: true,
    });
    expect((await ops.get('/settings/print-layouts')).body.manifest.title).toBe('Challan');
    expect(
      await prisma.auditLog.count({ where: { action: 'settings.print_layouts_updated' } }),
    ).toBe(1);

    expect(
      (await admin.put('/settings/print-layouts', { bilty: { copiesPerPage: 4 } })).status,
    ).toBe(400);
  });
});
