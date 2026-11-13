import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { TasksService } from '../src/tasks/tasks.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

type Client = Awaited<ReturnType<typeof loginAs>>;
let app: NestExpressApplication;
let prisma: PrismaService;
let tasks: TasksService;
let admin: Client;
let tenantId: string;
let adminId: string;

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
  tasks = app.get(TasksService);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  const naad = await prisma.tenant.create({ data: { slug: 'naad', name: 'Naad Logistics' } });
  tenantId = naad.id;
  admin = await loginAs(app, prisma, naad, ['ADMIN']);
  await loginAs(app, prisma, naad, ['OPS']);
  const users = await prisma.user.findMany({ where: { tenantId } });
  adminId = users.find((u) => u.roles.includes('ADMIN'))?.id as string;
  await prisma.user.update({
    where: { id: adminId },
    data: { name: 'Asha Mehta', phone: '+919876543210' },
  });
  // Ops has a mobile but nothing to do, so gets no digest.
  await prisma.user.updateMany({
    where: { tenantId, id: { not: adminId } },
    data: { phone: '+919812345678' },
  });
});

// 13 Nov 2026 in India time (UTC+5:30).
const at = (hhmm: string, day = '13') => new Date(`2026-11-${day}T${hhmm}:00+05:30`);

describe('task digest', () => {
  it('sends each person with open tasks one morning message, from the chosen hour until noon', async () => {
    expect(
      (
        await admin.post('/office-tasks', {
          title: 'Call HWH agent',
          assigneeUserId: adminId,
          dueAt: '2026-11-12T10:00:00.000Z',
        })
      ).status,
    ).toBe(201);

    // Off by default.
    expect(await tasks.queueDigests(tenantId, at('09:30'))).toBe(0);
    expect(
      (await admin.put('/settings/notifications', { staffDigest: { enabled: true, hour: 9 } }))
        .status,
    ).toBe(200);

    expect(await tasks.queueDigests(tenantId, at('08:30'))).toBe(0);
    expect(await tasks.queueDigests(tenantId, at('09:05'))).toBe(1);
    // Once a day, however often the sweep runs.
    expect(await tasks.queueDigests(tenantId, at('10:00'))).toBe(0);
    const sent = await prisma.notificationMessage.findMany({ where: { tenantId } });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      recipient: 'STAFF',
      userId: adminId,
      biltyId: null,
      mobile: '9876543210',
      event: 'TASK_DIGEST',
      status: 'QUEUED',
    });
    expect(sent[0]?.body).toMatch(
      /^Good morning Asha\. You have 1 open task: 1 overdue, 0 due today\./,
    );

    // Not in the afternoon; the next morning, again.
    expect(await tasks.queueDigests(tenantId, at('12:30', '14'))).toBe(0);
    expect(await tasks.queueDigests(tenantId, at('09:30', '14'))).toBe(1);
  });
});
