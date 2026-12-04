import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Role } from '@railivo/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashPassword } from '../src/auth/password';
import { PrismaService } from '../src/prisma/prisma.service';

export async function createTestApp() {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true });
  configureApp(app);
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

export async function resetDatabase(prisma: PrismaService) {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "AuditLog", "Session", "Collection", "Remittance", "BiltyEvent", "Load", "LoadSequence", "BiltyCharge", "Bilty", "BiltySequence", "Party",
      "ChargeType", "ModeSetting", "Branch", "CompanyProfile", "Rate", "Lease", "Leaseholder",
      "AgentStation", "Agent", "Station", "City", "Task", "TaskRule", "CustomField", "WorkflowRule", "WorkflowStep", "SavedReport", "NotificationMessage", "ApprovalRequest", "PartyAddress", "WalletEntry", "Wallet", "Plan", "OnlinePayment", "SignupRequest", "TenantWalletEntry", "SubscriptionInvoice", "TenantWallet", "Commission", "CommissionPayment", "CommissionRule", "Claim", "ClaimSequence", "Requirement", "RequirementSequence", "VoucherLine", "Voucher", "VoucherSequence", "Ledger", "Document", "Photo", "BiltyNote", "BiltyNoteSequence", "QuotationLine", "Quotation", "QuotationSequence", "InvoiceLine", "Invoice", "InvoiceSequence", "ReceiptSequence", "ShareLink", "BiltyGoodsLine", "LoadingPaymentAllocation", "LoadingPayment", "LoadingCharge", "HubDispatchItem", "HubDispatch", "HubDispatchSequence", "Hub", "User", "AccessRole", "Tenant" RESTART IDENTITY CASCADE`,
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

/** Creates a user with the given roles in the tenant and returns an authorised request helper. */
export async function loginAs(
  app: NestExpressApplication,
  prisma: PrismaService,
  tenant: { id: string; slug: string },
  roles: Role[],
) {
  const email = `${roles.join('-').toLowerCase()}-${tenant.slug}@example.com`;
  await createUser(prisma, tenant.id, { email, roles });
  const res = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ tenantSlug: tenant.slug, email, password: TEST_PASSWORD });
  if (res.status !== 200) throw new Error(`Login failed: ${res.status}`);
  const token = res.body.accessToken as string;
  const server = app.getHttpServer();
  return {
    token,
    get: (path: string) => request(server).get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, body?: object) =>
      request(server).post(path).set('Authorization', `Bearer ${token}`).send(body),
    put: (path: string, body?: object) =>
      request(server).put(path).set('Authorization', `Bearer ${token}`).send(body),
    delete: (path: string) => request(server).delete(path).set('Authorization', `Bearer ${token}`),
  };
}

type Client = Awaited<ReturnType<typeof loginAs>>;

/** Ids of the tenant's roles, by built-in key (ADMIN, OPS, ACCOUNTS, AGENT, WAREHOUSE_STAFF) and name. */
export async function roleIds(client: Client): Promise<Record<string, string>> {
  const res = await client.get('/roles');
  if (res.status !== 200) throw new Error(`Listing roles failed: ${res.status}`);
  const out: Record<string, string> = {};
  for (const r of res.body as { id: string; name: string; builtInKey: string | null }[]) {
    out[r.builtInKey ?? r.name] = r.id;
  }
  return out;
}
