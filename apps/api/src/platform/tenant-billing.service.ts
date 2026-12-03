import {
  BadRequestException,
  Injectable,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  monthCharge,
  previousMonth,
  type TenantEntryKind,
  type TenantWalletDto,
  type TenantWalletEntryInput,
} from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { indiaMonth, PlansService } from './plans.service';

type Db = Prisma.TransactionClient | PrismaService;

/** How often the monthly charge and trial ends are checked (never on its own in tests). */
const CHECK_EVERY_MS = 60 * 60 * 1000;

/** The first instant of a YYYY-MM month in India. */
const monthStart = (month: string) => new Date(`${month}-01T00:00:00+05:30`);
const nextMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/**
 * Company wallets and the monthly charge (decision 0073). Each company keeps money with the
 * platform; on the 1st, the month before is charged: the plan fee, and each bilty beyond those
 * included. Charges are made once per month, whatever runs them.
 */
@Injectable()
export class TenantBillingService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly plans: PlansService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.checkNow().catch((error) => console.error('Monthly billing check failed', error));
    }, CHECK_EVERY_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Ends trials that are over, then charges last month if it hasn't been. */
  async checkNow() {
    await this.endTrials();
    return this.chargeMonth(previousMonth(indiaMonth().month), null);
  }

  /* ---------- The wallet ---------- */

  async wallet(tenantId: string): Promise<TenantWalletDto> {
    const w = await this.prisma.tenantWallet.findUnique({ where: { tenantId } });
    const entries = w
      ? await this.prisma.tenantWalletEntry.findMany({
          where: { walletId: w.id },
          orderBy: { createdAt: 'desc' },
          take: 100,
        })
      : [];
    const balance = w?.balancePaise ?? 0;
    const credit = w?.creditLimitPaise ?? null;
    return {
      balancePaise: balance,
      creditLimitPaise: credit,
      overdue: balance < -(credit ?? 0),
      entries: entries.map((e) => ({
        id: e.id,
        kind: e.kind as TenantEntryKind,
        amountPaise: e.amountPaise,
        entryDate: e.entryDate.toISOString().slice(0, 10),
        periodMonth: e.periodMonth,
        mode: e.mode,
        reference: e.reference,
        note: e.note,
        createdByName: e.createdByName,
        cancelledAt: e.cancelledAt?.toISOString() ?? null,
      })),
    };
  }

  /** Money a company paid in, money given back, or a correction (platform only). Audited. */
  async addEntry(user: CurrentUserContext, tenantId: string, input: TenantWalletEntryInput) {
    await this.plans.assertPlatform(user);
    await this.prisma.$transaction(async (tx) => {
      const wallet = await this.walletFor(tx, tenantId);
      const signed = input.kind === 'REFUND' ? -input.amountPaise : input.amountPaise;
      if (input.kind === 'REFUND') {
        const { count } = await tx.tenantWallet.updateMany({
          where: { id: wallet.id, balancePaise: { gte: input.amountPaise } },
          data: { balancePaise: { decrement: input.amountPaise } },
        });
        if (!count) throw new BadRequestException('There is not enough in the wallet');
      } else {
        await tx.tenantWallet.update({
          where: { id: wallet.id },
          data: { balancePaise: { increment: signed } },
        });
      }
      const entry = await tx.tenantWalletEntry.create({
        data: {
          walletId: wallet.id,
          kind: input.kind,
          amountPaise: signed,
          entryDate: new Date(input.entryDate),
          mode: input.mode ?? null,
          reference: input.reference ?? null,
          note: input.note ?? null,
          createdById: user.userId,
          createdByName: await this.me(tx, user),
        },
      });
      await this.record(tx, user, tenantId, `tenant_wallet.${input.kind.toLowerCase()}`, entry.id, {
        amountPaise: signed,
        mode: input.mode ?? null,
        note: input.note ?? null,
      });
    });
    return this.wallet(tenantId);
  }

  async setCredit(user: CurrentUserContext, tenantId: string, creditLimitPaise: number | null) {
    await this.plans.assertPlatform(user);
    await this.prisma.$transaction(async (tx) => {
      const wallet = await this.walletFor(tx, tenantId);
      await tx.tenantWallet.update({ where: { id: wallet.id }, data: { creditLimitPaise } });
      await this.record(tx, user, tenantId, 'tenant_wallet.credit_changed', wallet.id, {
        before: wallet.creditLimitPaise,
        after: creditLimitPaise,
      });
    });
    return this.wallet(tenantId);
  }

  /** Cancels a mistaken entry; a monthly charge is cancelled the same way, to waive it. */
  async cancelEntry(user: CurrentUserContext, entryId: string, reason: string) {
    await this.plans.assertPlatform(user);
    const tenantId = await this.prisma.$transaction(async (tx) => {
      const e = await tx.tenantWalletEntry.findUnique({
        where: { id: entryId },
        include: { wallet: true },
      });
      if (!e) throw new NotFoundException('Entry not found');
      const { count } = await tx.tenantWalletEntry.updateMany({
        where: { id: entryId, cancelledAt: null },
        data: { cancelledAt: new Date(), cancelReason: reason },
      });
      if (!count) throw new BadRequestException('This entry is already cancelled');
      await tx.tenantWallet.update({
        where: { id: e.walletId },
        data: { balancePaise: { decrement: e.amountPaise } },
      });
      await this.record(tx, user, e.wallet.tenantId, 'tenant_wallet.entry_cancelled', entryId, {
        kind: e.kind,
        amountPaise: e.amountPaise,
        periodMonth: e.periodMonth,
        reason,
      });
      return e.wallet.tenantId;
    });
    return this.wallet(tenantId);
  }

  /* ---------- The monthly charge ---------- */

  /**
   * Charges a month to every company that was on a paid plan for it: active now, made before the
   * month ended, and not on trial in it. Each company's fee and extra bilties are charged once,
   * so running it again does nothing. Returns how many companies were charged.
   */
  async chargeMonth(month: string, user: CurrentUserContext | null) {
    if (user) await this.plans.assertPlatform(user);
    const start = monthStart(month);
    const end = monthStart(nextMonth(month));
    if (start > new Date()) throw new BadRequestException('That month hasn’t started yet');
    if (end > new Date()) throw new BadRequestException('Charge a month only once it has ended');
    const tenants = await this.prisma.tenant.findMany({
      where: {
        isPlatform: false,
        subscriptionStatus: 'ACTIVE',
        planCode: { not: null },
        createdAt: { lt: end },
        OR: [{ trialEndsAt: null }, { trialEndsAt: { lt: start } }],
      },
    });
    const plans = await this.prisma.plan.findMany();
    let charged = 0;
    for (const t of tenants) {
      const plan = plans.find((p) => p.code === t.planCode);
      if (!plan) continue;
      const bilties = await this.prisma.bilty.count({
        where: {
          tenantId: t.id,
          createdAt: { gte: start, lt: end },
          status: { not: 'CANCELLED' },
        },
      });
      const c = monthCharge(plan, bilties);
      const made = await this.prisma.$transaction(async (tx) => {
        const wallet = await this.walletFor(tx, t.id);
        const lines: { kind: 'FEE' | 'USAGE'; paise: number; note: string }[] = [
          { kind: 'FEE', paise: c.feePaise, note: `${plan.name} plan, ${month}` },
          {
            kind: 'USAGE',
            paise: c.usagePaise,
            note: `${c.extraBilties} bilties beyond ${plan.includedBilties}, ${month}`,
          },
        ];
        let any = false;
        for (const l of lines) {
          if (l.paise <= 0) continue;
          const exists = await tx.tenantWalletEntry.findUnique({
            where: {
              walletId_kind_periodMonth: { walletId: wallet.id, kind: l.kind, periodMonth: month },
            },
          });
          if (exists) continue;
          await tx.tenantWalletEntry.create({
            data: {
              walletId: wallet.id,
              kind: l.kind,
              amountPaise: -l.paise,
              entryDate: new Date(today()),
              periodMonth: month,
              note: l.note,
              createdById: user?.userId ?? null,
              createdByName: user ? await this.me(tx, user) : 'Monthly charge',
            },
          });
          await tx.tenantWallet.update({
            where: { id: wallet.id },
            data: { balancePaise: { decrement: l.paise } },
          });
          any = true;
        }
        if (any) {
          await this.audit.record(
            {
              tenantId: t.id,
              actorUserId: null,
              action: 'tenant_wallet.charged',
              entityType: 'TenantWallet',
              entityId: wallet.id,
              data: toJson({ month, plan: plan.code, bilties, ...c }),
            },
            tx,
          );
        }
        return any;
      });
      if (made) charged++;
    }
    return { month, charged };
  }

  /** Trials that are over become active; the plan is charged from the month after. */
  async endTrials() {
    const ended = await this.prisma.tenant.findMany({
      where: { subscriptionStatus: 'TRIAL', trialEndsAt: { lt: new Date(today()) } },
      select: { id: true },
    });
    for (const t of ended) {
      await this.prisma.tenant.update({
        where: { id: t.id },
        data: { subscriptionStatus: 'ACTIVE' },
      });
      await this.audit.record({
        tenantId: t.id,
        actorUserId: null,
        action: 'tenant.trial_ended',
        entityType: 'Tenant',
        entityId: t.id,
      });
    }
    return ended.length;
  }

  /* ---------- Helpers ---------- */

  private async walletFor(tx: Prisma.TransactionClient, tenantId: string) {
    const tenant = await tx.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
    if (!tenant) throw new NotFoundException('Company not found');
    return tx.tenantWallet.upsert({ where: { tenantId }, create: { tenantId }, update: {} });
  }

  private async me(db: Db, user: CurrentUserContext) {
    const me = await db.user.findUnique({ where: { id: user.userId }, select: { name: true } });
    return me?.name ?? null;
  }

  /** Recorded on the platform, which made the change, with the company it was for. */
  private record(
    tx: Prisma.TransactionClient,
    user: CurrentUserContext,
    tenantId: string,
    action: string,
    id: string,
    data: object,
  ) {
    return this.audit.record(
      {
        tenantId: user.tenantId,
        actorUserId: user.userId,
        action,
        entityType: 'TenantWallet',
        entityId: id,
        data: toJson({ company: tenantId, ...data }),
      },
      tx,
    );
  }
}
