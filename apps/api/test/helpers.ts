import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Role } from '@railivo/shared';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/prisma/prisma.service';

export async function createTestApp() {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

export async function resetDatabase(prisma: PrismaService) {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "AuditLog", "Session", "User", "Tenant" RESTART IDENTITY CASCADE',
  );
}

export const TEST_PASSWORD = 'correct-horse-battery-staple';

export async function createUser(
  prisma: PrismaService,
  tenantId: string,
  overrides: { email?: string; roles?: Role[]; isActive?: boolean } = {},
) {
  return prisma.user.create({
    data: {
      tenantId,
      name: 'Test User',
      email: overrides.email ?? 'admin@example.com',
      passwordHash: await hashPassword(TEST_PASSWORD),
      roles: overrides.roles ?? ['ADMIN'],
      isActive: overrides.isActive ?? true,
    },
  });
}
