// Creates the Railivo tenant and the first super admin. Safe to run more than once:
// it never changes an existing admin's password.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { hashPassword } from '../src/auth/password';
import { PrismaClient } from '../src/generated/prisma/client';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} must be set in apps/api/.env`);
  return value;
}

async function main() {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: required('DATABASE_URL') }),
  });

  try {
    const tenant = await prisma.tenant.upsert({
      where: { slug: required('SEED_TENANT_SLUG') },
      // The company that runs Railivo is the platform (decision 0072).
      update: { isPlatform: true },
      create: {
        slug: required('SEED_TENANT_SLUG'),
        name: required('SEED_TENANT_NAME'),
        isPlatform: true,
      },
    });

    const email = required('SEED_ADMIN_EMAIL').toLowerCase();
    const existing = await prisma.user.findUnique({
      where: { tenantId_email: { tenantId: tenant.id, email } },
    });

    if (existing) {
      console.log(`Admin ${email} already exists; left unchanged.`);
      return;
    }

    const password = required('SEED_ADMIN_PASSWORD');
    if (password.length < 12) throw new Error('SEED_ADMIN_PASSWORD must be at least 12 characters');

    await prisma.user.create({
      data: {
        tenantId: tenant.id,
        name: required('SEED_ADMIN_NAME'),
        email,
        passwordHash: await hashPassword(password),
        roles: ['SUPER_ADMIN'],
      },
    });
    console.log(`Created tenant "${tenant.slug}" and super admin ${email}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
