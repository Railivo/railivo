import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Awaited<ReturnType<typeof loginAs>>;
let ops: Awaited<ReturnType<typeof loginAs>>;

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

describe('sticker layouts', () => {
  it('starts with the defaults; admins save their own, everyone printing reads them', async () => {
    const start = await ops.get('/settings/stickers');
    expect(start.status).toBe(200);
    expect(start.body.templates.map((t: { id: string }) => t.id)).toEqual([
      'standard',
      'load-marking',
    ]);

    const mine = {
      defaultId: 'chennai',
      markCode: 'NS',
      templates: [
        {
          id: 'chennai',
          name: 'Load marking',
          showQr: false,
          lines: [
            {
              text: '{to_code}/{mark}/{dest_pkgs}/{agent}',
              size: 'XL',
              style: 'bold',
              upper: true,
              place: 'top',
            },
          ],
        },
      ],
    };
    expect((await ops.put('/settings/stickers', mine)).status).toBe(403);
    const saved = await admin.put('/settings/stickers', mine);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect((await ops.get('/settings/stickers')).body).toMatchObject({
      defaultId: 'chennai',
      markCode: 'NS',
    });
    // The first choice must be one of the layouts.
    expect((await admin.put('/settings/stickers', { ...mine, defaultId: 'gone' })).status).toBe(
      400,
    );
  });
});
