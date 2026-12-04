import {
  BadRequestException,
  Injectable,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  calculateGst,
  financialYear,
  monthCharge,
  previousMonth,
  SUBSCRIPTION_GST_BPS,
  SUBSCRIPTION_SAC,
  type SubscriptionInvoiceDto,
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
          include: { invoice: { select: { id: true, number: true } } },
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
        invoice: e.invoice,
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
      if (e.invoiceId) {
        throw new BadRequestException(
          'This is part of a monthly invoice: cancel the invoice to waive the month',
        );
      }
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

  /** Money a company paid online (decision 0078): a top-up, inside the payment's transaction. */
  async creditOnline(
    tx: Prisma.TransactionClient,
    tenantId: string,
    amountPaise: number,
    paymentId: string,
  ) {
    const wallet = await this.walletFor(tx, tenantId);
    await tx.tenantWallet.update({
      where: { id: wallet.id },
      data: { balancePaise: { increment: amountPaise } },
    });
    await tx.tenantWalletEntry.create({
      data: {
        walletId: wallet.id,
        kind: 'TOPUP',
        amountPaise,
        entryDate: new Date(today()),
        mode: 'OTHER',
        reference: paymentId,
        note: 'Paid online (Razorpay)',
        createdByName: 'Razorpay',
      },
    });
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
      if (c.totalPaise <= 0) continue;
      try {
        await this.prisma.$transaction((tx) =>
          this.invoiceMonth(tx, t, plan, month, bilties, c, user),
        );
        charged++;
      } catch (error) {
        // Already invoiced (a second run, or two at once): nothing more to do for this company.
        if ((error as { code?: string }).code === 'P2002' || error instanceof AlreadyInvoiced) {
          continue;
        }
        throw error;
      }
    }
    return { month, charged };
  }

  /**
   * One month's tax invoice for a company (decision 0077): the plan fee and extra bilties, with
   * GST at 18%. The platform's first branch with a GSTIN is the supplier; the company's decides
   * the place of supply (another state: IGST; the same: CGST and SGST). Its wallet is charged the
   * total, as three entries linked to the invoice.
   */
  private async invoiceMonth(
    tx: Prisma.TransactionClient,
    t: { id: string; name: string },
    plan: { name: string; includedBilties: number },
    month: string,
    bilties: number,
    c: ReturnType<typeof monthCharge>,
    user: CurrentUserContext | null,
  ) {
    if (
      await tx.subscriptionInvoice.findUnique({
        where: { tenantId_month: { tenantId: t.id, month } },
      })
    ) {
      throw new AlreadyInvoiced();
    }
    const platform = await tx.tenant.findFirst({ where: { isPlatform: true } });
    const [supplierBranch, recipientBranch, supplierProfile, recipientProfile] = await Promise.all([
      platform ? this.gstBranch(tx, platform.id) : null,
      this.gstBranch(tx, t.id),
      platform ? tx.companyProfile.findUnique({ where: { tenantId: platform.id } }) : null,
      tx.companyProfile.findUnique({ where: { tenantId: t.id } }),
    ]);
    const supplierState = supplierBranch?.stateCode ?? recipientBranch?.stateCode ?? '24';
    const recipientState = recipientBranch?.stateCode ?? supplierState;
    const lines = [
      {
        description: `${plan.name} plan, ${month}`,
        sac: SUBSCRIPTION_SAC,
        taxablePaise: c.feePaise,
      },
      ...(c.usagePaise > 0
        ? [
            {
              description: `${c.extraBilties} bilties beyond ${plan.includedBilties}, ${month}`,
              sac: SUBSCRIPTION_SAC,
              taxablePaise: c.usagePaise,
            },
          ]
        : []),
    ].filter((l) => l.taxablePaise > 0);
    const taxable = lines.reduce((sum, l) => sum + l.taxablePaise, 0);
    const gst = calculateGst({
      taxablePaise: taxable,
      gstRateBps: SUBSCRIPTION_GST_BPS,
      supplierStateCode: supplierState,
      originStateCode: recipientState,
      billedPartyGstin: recipientBranch?.gstin ?? null,
    });
    const day = today();
    const fy = financialYear(day);
    const last = await tx.subscriptionInvoice.findFirst({
      where: { fy },
      orderBy: { seq: 'desc' },
      select: { seq: true },
    });
    const seq = (last?.seq ?? 0) + 1;
    const number = `${supplierProfile?.tenantCode ?? 'RLV'}/SUB/${fy}/${String(seq).padStart(4, '0')}`;
    const party = (
      name: string,
      branch: {
        gstin: string | null;
        stateCode: string;
        address: string | null;
        city: string;
      } | null,
      state: string,
    ) => ({
      name,
      gstin: branch?.gstin ?? null,
      stateCode: branch?.stateCode ?? state,
      address: branch ? [branch.address, branch.city].filter(Boolean).join(', ') : null,
    });
    const invoice = await tx.subscriptionInvoice.create({
      data: {
        tenantId: t.id,
        fy,
        seq,
        number,
        month,
        invoiceDate: new Date(day),
        details: toJson({
          supplier: party(
            supplierProfile?.legalName ?? platform?.name ?? 'Railivo',
            supplierBranch,
            supplierState,
          ),
          recipient: party(recipientProfile?.legalName ?? t.name, recipientBranch, recipientState),
          lines,
        }),
        taxablePaise: taxable,
        cgstPaise: gst.cgstPaise,
        sgstPaise: gst.sgstPaise,
        utgstPaise: gst.utgstPaise,
        igstPaise: gst.igstPaise,
        totalTaxPaise: gst.totalTaxPaise,
        totalPaise: taxable + gst.totalTaxPaise,
        taxType: gst.taxType,
        placeOfSupply: gst.placeOfSupply,
      },
    });
    const wallet = await this.walletFor(tx, t.id);
    const by = user ? await this.me(tx, user) : 'Monthly charge';
    const charges: { kind: 'FEE' | 'USAGE' | 'GST'; paise: number; note: string }[] = [
      { kind: 'FEE', paise: c.feePaise, note: `${plan.name} plan, ${month}, invoice ${number}` },
      {
        kind: 'USAGE',
        paise: c.usagePaise,
        note: `${c.extraBilties} bilties beyond ${plan.includedBilties}, ${month}, invoice ${number}`,
      },
      { kind: 'GST', paise: gst.totalTaxPaise, note: `GST 18%, invoice ${number}` },
    ];
    for (const l of charges) {
      if (l.paise <= 0) continue;
      await tx.tenantWalletEntry.create({
        data: {
          walletId: wallet.id,
          kind: l.kind,
          amountPaise: -l.paise,
          entryDate: new Date(day),
          periodMonth: month,
          note: l.note,
          invoiceId: invoice.id,
          createdById: user?.userId ?? null,
          createdByName: by,
        },
      });
    }
    await tx.tenantWallet.update({
      where: { id: wallet.id },
      data: { balancePaise: { decrement: taxable + gst.totalTaxPaise } },
    });
    await this.audit.record(
      {
        tenantId: t.id,
        actorUserId: null,
        action: 'tenant_wallet.charged',
        entityType: 'SubscriptionInvoice',
        entityId: invoice.id,
        data: toJson({ month, number, bilties, ...c, taxPaise: gst.totalTaxPaise }),
      },
      tx,
    );
  }

  /** The branch whose GSTIN goes on invoices: the first with one, else the first. */
  private gstBranch(tx: Prisma.TransactionClient, tenantId: string) {
    return tx.branch.findFirst({
      where: { tenantId, isActive: true },
      orderBy: [{ gstin: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
    });
  }

  /* ---------- Invoices (decision 0077) ---------- */

  async invoices(where: { tenantId?: string }): Promise<SubscriptionInvoiceDto[]> {
    const rows = await this.prisma.subscriptionInvoice.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return this.invoiceDtos(rows);
  }

  /** One invoice, for the platform or for the company it was issued to. */
  async invoice(user: CurrentUserContext, id: string): Promise<SubscriptionInvoiceDto> {
    const row = await this.prisma.subscriptionInvoice.findUnique({ where: { id } });
    const mine = row?.tenantId === user.tenantId;
    if (!row || (!mine && !(await this.isPlatform(user)))) {
      throw new NotFoundException('Invoice not found');
    }
    return (await this.invoiceDtos([row]))[0] as SubscriptionInvoiceDto;
  }

  /**
   * Cancels a month's invoice, to waive or correct it (platform only): its charges come off the
   * wallet. It stays on record as cancelled, and the month can be charged again.
   */
  async cancelInvoice(user: CurrentUserContext, id: string, reason: string) {
    await this.plans.assertPlatform(user);
    await this.prisma.$transaction(async (tx) => {
      const inv = await tx.subscriptionInvoice.findUnique({ where: { id } });
      if (!inv) throw new NotFoundException('Invoice not found');
      if (inv.cancelledAt) throw new BadRequestException('This invoice is already cancelled');
      const entries = await tx.tenantWalletEntry.findMany({
        where: { invoiceId: id, cancelledAt: null },
      });
      const back = entries.reduce((sum, e) => sum - e.amountPaise, 0);
      await tx.tenantWalletEntry.updateMany({
        where: { invoiceId: id, cancelledAt: null },
        data: { cancelledAt: new Date(), cancelReason: reason, periodMonth: null },
      });
      const wallet = entries[0]?.walletId;
      if (wallet) {
        await tx.tenantWallet.update({
          where: { id: wallet },
          data: { balancePaise: { increment: back } },
        });
      }
      // Frees the month: a new invoice can be made for it.
      await tx.subscriptionInvoice.update({
        where: { id },
        data: {
          cancelledAt: new Date(),
          cancelReason: reason,
          month: `${inv.month}-x${Date.now()}`,
        },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'subscription_invoice.cancelled',
          entityType: 'SubscriptionInvoice',
          entityId: id,
          data: toJson({ number: inv.number, company: inv.tenantId, month: inv.month, reason }),
        },
        tx,
      );
    });
    return (await this.invoices({})).find((i) => i.id === id) as SubscriptionInvoiceDto;
  }

  private async invoiceDtos(
    rows: Prisma.SubscriptionInvoiceGetPayload<object>[],
  ): Promise<SubscriptionInvoiceDto[]> {
    const tenants = await this.prisma.tenant.findMany({
      where: { id: { in: rows.map((r) => r.tenantId) } },
      select: { id: true, name: true },
    });
    return rows.map((r) => {
      const d = r.details as unknown as Pick<
        SubscriptionInvoiceDto,
        'supplier' | 'recipient' | 'lines'
      >;
      return {
        id: r.id,
        number: r.number,
        month: r.month.slice(0, 7),
        invoiceDate: r.invoiceDate.toISOString().slice(0, 10),
        tenant: tenants.find((x) => x.id === r.tenantId) ?? { id: r.tenantId, name: '' },
        supplier: d.supplier,
        recipient: d.recipient,
        lines: d.lines,
        taxablePaise: r.taxablePaise,
        cgstPaise: r.cgstPaise,
        sgstPaise: r.sgstPaise,
        utgstPaise: r.utgstPaise,
        igstPaise: r.igstPaise,
        totalTaxPaise: r.totalTaxPaise,
        totalPaise: r.totalPaise,
        taxType: r.taxType,
        placeOfSupply: r.placeOfSupply,
        cancelledAt: r.cancelledAt?.toISOString() ?? null,
        cancelReason: r.cancelReason,
      };
    });
  }

  private async isPlatform(user: CurrentUserContext) {
    try {
      await this.plans.assertPlatform(user);
      return true;
    } catch {
      return false;
    }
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

/** A company's month already has its invoice. */
class AlreadyInvoiced extends Error {}
