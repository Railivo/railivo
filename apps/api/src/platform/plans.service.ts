import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type BillingDto,
  type BrandDto,
  DEFAULT_PLANS,
  monthCharge,
  type PlanDto,
  type PlanFeature,
  type PlanInput,
  type PlatformTenantDto,
  type SiteDto,
  type SubscriptionStatus,
  type TenantPlanInput,
  withinLimit,
} from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Plan, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

type Db = Prisma.TransactionClient | PrismaService;

/** The first day of this month in India, as a Date, and the month as YYYY-MM. */
export function indiaMonth(now = new Date()) {
  const month = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
  return { month, start: new Date(`${month}-01T00:00:00+05:30`) };
}

/**
 * Plans and subscriptions (decision 0072). The platform is the company that runs Railivo: its
 * super admins set the plans and put each company on one. Each company sees its own plan and use.
 */
@Injectable()
export class PlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  /* ---------- Who is the platform ---------- */

  /** Only super admins of the platform company manage plans and companies. */
  async assertPlatform(user: CurrentUserContext): Promise<void> {
    if (!user.roles.includes('SUPER_ADMIN')) {
      throw new ForbiddenException('Only the platform’s super admins can do this');
    }
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: user.tenantId },
      select: { isPlatform: true },
    });
    if (!tenant?.isPlatform) {
      throw new ForbiddenException('Only the platform’s super admins can do this');
    }
  }

  /* ---------- Plans ---------- */

  /** Every plan, best first; the three starting plans are made the first time. */
  async plans(): Promise<PlanDto[]> {
    if ((await this.prisma.plan.count()) === 0) {
      await this.prisma.plan.createMany({
        data: DEFAULT_PLANS.map((p) => ({ ...p, description: p.description ?? null })),
        skipDuplicates: true,
      });
    }
    const rows = await this.prisma.plan.findMany({
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });
    return rows.map(toPlanDto);
  }

  async savePlan(user: CurrentUserContext, input: PlanInput): Promise<PlanDto> {
    await this.assertPlatform(user);
    const before = await this.prisma.plan.findUnique({ where: { code: input.code } });
    const data = { ...input, description: input.description ?? null };
    const saved = before
      ? await this.prisma.plan.update({ where: { code: input.code }, data })
      : await this.prisma.plan.create({ data });
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      action: before ? 'plan.updated' : 'plan.created',
      entityType: 'Plan',
      entityId: saved.id,
      data: toJson({ before: before ? toPlanDto(before) : null, after: input }),
    });
    return toPlanDto(saved);
  }

  /* ---------- Companies ---------- */

  /** Every company using Railivo, with its plan, status and use this month. */
  async tenants(user: CurrentUserContext): Promise<PlatformTenantDto[]> {
    await this.assertPlatform(user);
    const { start } = indiaMonth();
    const [tenants, plans, users, branches, bilties, wallets] = await Promise.all([
      this.prisma.tenant.findMany({ orderBy: { createdAt: 'asc' } }),
      this.plans(),
      this.prisma.user.groupBy({
        by: ['tenantId'],
        where: countedUsers,
        _count: { _all: true },
      }),
      this.prisma.branch.groupBy({
        by: ['tenantId'],
        where: { isActive: true },
        _count: { _all: true },
      }),
      this.prisma.bilty.groupBy({
        by: ['tenantId'],
        where: { createdAt: { gte: start }, status: { not: 'CANCELLED' } },
        _count: { _all: true },
      }),
      this.prisma.tenantWallet.findMany(),
    ]);
    const n = (rows: { tenantId: string; _count: { _all: number } }[], id: string) =>
      rows.find((r) => r.tenantId === id)?._count._all ?? 0;
    return tenants.map((t) => {
      const plan = plans.find((p) => p.code === t.planCode);
      return {
        id: t.id,
        slug: t.slug,
        name: t.name,
        isPlatform: t.isPlatform,
        status: t.subscriptionStatus as SubscriptionStatus,
        plan: plan ? { code: plan.code, name: plan.name } : null,
        trialEndsAt: t.trialEndsAt?.toISOString().slice(0, 10) ?? null,
        createdAt: t.createdAt.toISOString(),
        users: n(users, t.id),
        branches: n(branches, t.id),
        biltiesThisMonth: n(bilties, t.id),
        customDomain: t.customDomain,
        walletBalancePaise: wallets.find((w) => w.tenantId === t.id)?.balancePaise ?? 0,
        overdue: (() => {
          const w = wallets.find((x) => x.tenantId === t.id);
          return w ? w.balancePaise < -(w.creditLimitPaise ?? 0) : false;
        })(),
      };
    });
  }

  /** Puts a company on a plan and sets its status. Audited on the platform. */
  async setTenantPlan(user: CurrentUserContext, tenantId: string, input: TenantPlanInput) {
    await this.assertPlatform(user);
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Company not found');
    if (tenant.isPlatform && input.status !== 'ACTIVE') {
      throw new BadRequestException('The platform company itself can’t be suspended or closed');
    }
    const plan = await this.prisma.plan.findUnique({ where: { code: input.planCode } });
    if (!plan) throw new BadRequestException('Choose a plan');
    if (input.status === 'TRIAL' && !input.trialEndsAt) {
      throw new BadRequestException('A trial needs the date it ends');
    }
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        planCode: plan.code,
        subscriptionStatus: input.status,
        trialEndsAt:
          input.status === 'TRIAL' && input.trialEndsAt ? new Date(input.trialEndsAt) : null,
      },
    });
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      action: 'tenant.plan_changed',
      entityType: 'Tenant',
      entityId: tenantId,
      data: toJson({
        company: tenant.name,
        before: {
          planCode: tenant.planCode,
          status: tenant.subscriptionStatus,
          trialEndsAt: tenant.trialEndsAt?.toISOString().slice(0, 10) ?? null,
        },
        after: input,
      }),
    });
    return (await this.tenants(user)).find((t) => t.id === tenantId) as PlatformTenantDto;
  }

  /* ---------- A company's own ---------- */

  /** The company's plan, status and use this month (Settings → Plan and billing). */
  async billing(tenantId: string): Promise<Omit<BillingDto, 'wallet'>> {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const plan = tenant.planCode
      ? await this.prisma.plan.findUnique({ where: { code: tenant.planCode } })
      : null;
    const { month, start } = indiaMonth();
    const [bilties, users, branches] = await Promise.all([
      this.prisma.bilty.count({
        where: { tenantId, createdAt: { gte: start }, status: { not: 'CANCELLED' } },
      }),
      this.prisma.user.count({ where: { tenantId, ...countedUsers } }),
      this.prisma.branch.count({ where: { tenantId, isActive: true } }),
    ]);
    return {
      status: tenant.subscriptionStatus as SubscriptionStatus,
      trialEndsAt: tenant.trialEndsAt?.toISOString().slice(0, 10) ?? null,
      plan: plan ? toPlanDto(plan) : null,
      usage: { month, bilties, users, branches },
      estimate: plan ? monthCharge(plan, bilties) : null,
    };
  }

  /**
   * Refuses one more user or branch beyond the company's plan. Office and agent logins count;
   * customer and leaseholder logins don't. A company with no plan has no limits.
   */
  async assertCanAdd(db: Db, tenantId: string, what: 'users' | 'branches'): Promise<void> {
    const tenant = await db.tenant.findUnique({
      where: { id: tenantId },
      select: { planCode: true },
    });
    if (!tenant?.planCode) return;
    const plan = await db.plan.findUnique({ where: { code: tenant.planCode } });
    if (!plan) return;
    const limit = what === 'users' ? plan.maxUsers : plan.maxBranches;
    const current =
      what === 'users'
        ? await db.user.count({ where: { tenantId, ...countedUsers } })
        : await db.branch.count({ where: { tenantId, isActive: true } });
    if (!withinLimit(limit, current)) {
      throw new BadRequestException(
        `Your ${plan.name} plan allows ${limit} ${what === 'users' ? 'logins' : 'branches'}. Ask us to move you to a bigger plan.`,
      );
    }
  }

  /* ---------- Own brand and domain (decision 0076) ---------- */

  /**
   * The company's own name and logo, when its plan includes its own brand; otherwise null, and
   * Railivo's brand is shown. The logo link lasts an hour.
   */
  async brandFor(tenantId: string): Promise<BrandDto | null> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { name: true, planCode: true },
    });
    if (!tenant?.planCode) return null;
    const plan = await this.prisma.plan.findUnique({ where: { code: tenant.planCode } });
    if (!plan?.features.includes('ownBrand')) return null;
    const profile = await this.prisma.companyProfile.findUnique({ where: { tenantId } });
    return {
      name: profile?.brandName || profile?.legalName || tenant.name,
      logoUrl:
        profile?.logoKey && profile.logoType
          ? await this.storage.link(profile.logoKey, profile.logoType, 60 * 60)
          : null,
    };
  }

  /** The company a web address belongs to, for its own site; null for Railivo's own address. */
  async siteFor(host: string): Promise<SiteDto | null> {
    const clean = host.trim().toLowerCase().replace(/:\d+$/, '');
    if (!clean) return null;
    const tenant = await this.prisma.tenant.findUnique({
      where: { customDomain: clean },
      select: { id: true, slug: true, isActive: true, subscriptionStatus: true },
    });
    if (!tenant?.isActive || tenant.subscriptionStatus === 'CLOSED') return null;
    return { slug: tenant.slug, brand: await this.brandFor(tenant.id) };
  }

  /** Sets or clears a company's own web address (platform). Audited. */
  async setDomain(user: CurrentUserContext, tenantId: string, customDomain: string | null) {
    await this.assertPlatform(user);
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Company not found');
    try {
      await this.prisma.tenant.update({ where: { id: tenantId }, data: { customDomain } });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new BadRequestException('That address is already used by another company');
      }
      throw error;
    }
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      action: 'tenant.domain_changed',
      entityType: 'Tenant',
      entityId: tenantId,
      data: toJson({ company: tenant.name, before: tenant.customDomain, after: customDomain }),
    });
    return (await this.tenants(user)).find((t) => t.id === tenantId) as PlatformTenantDto;
  }

  /** A suspended or closed company can't book new bilties (decision 0073). */
  async assertCanBook(db: Db, tenantId: string): Promise<void> {
    const t = await db.tenant.findUnique({
      where: { id: tenantId },
      select: { subscriptionStatus: true },
    });
    if (t?.subscriptionStatus === 'SUSPENDED' || t?.subscriptionStatus === 'CLOSED') {
      throw new ForbiddenException(
        t.subscriptionStatus === 'SUSPENDED'
          ? 'Your Railivo account is suspended, so new bilties can’t be booked. Please contact Railivo.'
          : 'Your Railivo account is closed.',
      );
    }
  }

  /** Whether the company's plan includes a feature; no plan means everything. */
  async hasFeature(tenantId: string, feature: PlanFeature): Promise<boolean> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { planCode: true },
    });
    if (!tenant?.planCode) return true;
    const plan = await this.prisma.plan.findUnique({ where: { code: tenant.planCode } });
    return !plan || plan.features.includes(feature);
  }
}

/** Logins that count against a plan: office and agent staff, not customers or leaseholders. */
const countedUsers = { isActive: true, partyId: null, leaseholderId: null };

function toPlanDto(p: Plan): PlanDto {
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    description: p.description,
    monthlyFeePaise: p.monthlyFeePaise,
    includedBilties: p.includedBilties,
    extraBiltyPaise: p.extraBiltyPaise,
    maxBranches: p.maxBranches,
    maxUsers: p.maxUsers,
    features: p.features as PlanFeature[],
    isActive: p.isActive,
    sortOrder: p.sortOrder,
  };
}
