import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  allocateOldestFirst,
  type BillingCycle,
  can,
  formatInr,
  type LoadingAgentBalance,
  type LoadingChargeDto,
  type LoadingChargeInput,
  type LoadingChargeStatus,
  type LoadingPaymentDto,
  type LoadingPaymentInput,
  type LoadingStatement,
  type LoadingStatementLine,
} from '@railivo/shared';
import { branchScope } from '../access/access.service';
import { PostingsService } from '../accounts/postings.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { type Actor, ShipmentEventsService } from '../shipments/shipment-events.service';

type Db = Prisma.TransactionClient;

const chargeInclude = {
  agent: { select: { id: true, name: true } },
  load: { select: { id: true, number: true, trainNumber: true } },
  dispatch: { select: { id: true, number: true } },
} satisfies Prisma.LoadingChargeInclude;
type ChargeRow = Prisma.LoadingChargeGetPayload<{ include: typeof chargeInclude }>;

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function toChargeDto(c: ChargeRow): LoadingChargeDto {
  return {
    id: c.id,
    agent: c.agent,
    load: c.load,
    dispatch: c.dispatch,
    type: c.type,
    amountPaise: c.amountPaise,
    paidPaise: c.paidPaise,
    chargedOn: isoDate(c.chargedOn),
    note: c.note,
    status: c.status,
    source: c.source === 'AGENT' ? 'AGENT' : 'OFFICE',
    enteredByName: c.enteredByName,
    approvedByName: c.approvedByName,
    approvedAt: c.approvedAt?.toISOString() ?? null,
    rejectReason: c.rejectReason,
    createdAt: c.createdAt.toISOString(),
  };
}

function toPaymentDto(p: Prisma.LoadingPaymentGetPayload<object>): LoadingPaymentDto {
  return {
    id: p.id,
    amountPaise: p.amountPaise,
    paidOn: isoDate(p.paidOn),
    mode: p.mode,
    reference: p.reference,
    note: p.note,
    createdByName: p.createdByName,
    cancelledAt: p.cancelledAt?.toISOString() ?? null,
    cancelReason: p.cancelReason,
  };
}

/**
 * Loading charges and payments to loading agents (docs/PLAN.md 5.5a). Kept apart from To Pay:
 * this is money Naad owes the agent, never netted against what the agent owes Naad.
 */
@Injectable()
export class LoadingChargesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly events: ShipmentEventsService,
    private readonly postings: PostingsService,
  ) {}

  /* ---------- Charges ---------- */

  async list(
    user: CurrentUserContext,
    filter: {
      loadId?: string;
      dispatchId?: string;
      agentId?: string;
      status?: LoadingChargeStatus;
    },
  ): Promise<LoadingChargeDto[]> {
    const rows = await this.prisma.loadingCharge.findMany({
      where: {
        tenantId: user.tenantId,
        ...branchScope(user.branchIds),
        ...(filter.loadId ? { loadId: filter.loadId } : {}),
        ...(filter.dispatchId ? { dispatchId: filter.dispatchId } : {}),
        ...(filter.agentId ? { agentId: filter.agentId } : {}),
        ...(filter.status ? { status: filter.status } : {}),
      },
      include: chargeInclude,
      orderBy: [{ chargedOn: 'desc' }, { createdAt: 'desc' }],
      take: 500,
    });
    return rows.map(toChargeDto);
  }

  /** The charge types the company has set up. */
  async types(tenantId: string): Promise<string[]> {
    return (await this.settings.ensureDefaults(tenantId)).loadingChargeTypes;
  }

  async create(
    user: CurrentUserContext,
    input: LoadingChargeInput,
    source: 'OFFICE' | 'AGENT',
  ): Promise<LoadingChargeDto> {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, source, tx);
      const profile = await this.settings.ensureDefaults(user.tenantId, tx);
      if (!profile.loadingChargeTypes.includes(input.type)) {
        throw new BadRequestException('Choose one of the charge types in settings');
      }
      const agent = await tx.agent.findFirst({
        where: { id: input.agentId, tenantId: user.tenantId },
      });
      if (!agent) throw new NotFoundException('Agent not found');
      if (source === 'AGENT' && actor.agentId !== input.agentId) {
        throw new ForbiddenException('You can only enter your own charges');
      }

      const branchId = await this.targetBranch(tx, actor, user, input);
      // Charges from the agent, or from office staff who can't approve, wait for approval.
      const approved = source === 'OFFICE' && can(user.permissions, 'loadingPayments', 'EDIT');
      const charge = await tx.loadingCharge.create({
        data: {
          tenantId: user.tenantId,
          branchId,
          agentId: input.agentId,
          loadId: input.loadId ?? null,
          dispatchId: input.dispatchId ?? null,
          type: input.type,
          amountPaise: input.amountPaise,
          chargedOn: new Date(input.chargedOn),
          note: input.note ?? null,
          status: approved ? 'APPROVED' : 'PENDING',
          source,
          enteredById: user.userId,
          enteredByName: actor.name,
          ...(approved ? { approvedAt: new Date(), approvedByName: actor.name } : {}),
        },
        include: chargeInclude,
      });
      await this.postings.sync(
        tx,
        { tenantId: user.tenantId, userId: user.userId },
        'LOADING_CHARGE',
        charge.id,
      );
      await this.record(tx, actor, 'loading_charge.created', 'LoadingCharge', charge.id, {
        agent: agent.name,
        type: input.type,
        amountPaise: input.amountPaise,
        load: charge.load?.number,
        dispatch: charge.dispatch?.number,
        status: charge.status,
      });
      return toChargeDto(charge);
    });
  }

  /** The load or dispatch a charge is for; agents may only charge for work at their hubs. */
  private async targetBranch(
    tx: Db,
    actor: Actor,
    user: CurrentUserContext,
    input: LoadingChargeInput,
  ): Promise<string> {
    const scope = actor.source === 'OFFICE' ? branchScope(user.branchIds) : {};
    if (input.loadId) {
      const load = await tx.load.findFirst({
        where: { id: input.loadId, tenantId: user.tenantId, ...scope },
      });
      if (!load || load.status === 'CANCELLED') throw new NotFoundException('Load not found');
      if (actor.source === 'AGENT') {
        const hubs = await tx.hub.findMany({
          where: { tenantId: user.tenantId, agentIds: { has: actor.agentId as string } },
          select: { stationIds: true },
        });
        const atHub = hubs.some((h) => h.stationIds.includes(load.originStationId));
        if (load.originAgentId !== actor.agentId && !atHub) {
          throw new ForbiddenException('This load is not one you loaded');
        }
      }
      return load.branchId;
    }
    const dispatch = await tx.hubDispatch.findFirst({
      where: { id: input.dispatchId as string, tenantId: user.tenantId, ...scope },
      include: { hub: { select: { agentIds: true } } },
    });
    if (!dispatch || dispatch.status === 'CANCELLED')
      throw new NotFoundException('Dispatch not found');
    if (actor.source === 'AGENT' && !dispatch.hub.agentIds.includes(actor.agentId as string)) {
      throw new ForbiddenException('This dispatch is not to your hub');
    }
    return dispatch.branchId;
  }

  async approve(user: CurrentUserContext, chargeIds: string[]): Promise<LoadingChargeDto[]> {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      const ids = [...new Set(chargeIds)];
      const rows = await tx.loadingCharge.findMany({
        where: { tenantId: user.tenantId, id: { in: ids }, ...branchScope(user.branchIds) },
      });
      if (rows.length !== ids.length) throw new NotFoundException('Charge not found');
      if (rows.some((r) => r.status !== 'PENDING')) {
        throw new BadRequestException('Only charges waiting for approval can be approved');
      }
      await tx.loadingCharge.updateMany({
        where: { id: { in: ids } },
        data: { status: 'APPROVED', approvedAt: new Date(), approvedByName: actor.name },
      });
      for (const chargeId of ids)
        await this.postings.sync(
          tx,
          { tenantId: user.tenantId, userId: user.userId },
          'LOADING_CHARGE',
          chargeId,
        );
      await this.record(tx, actor, 'loading_charge.approved', 'LoadingCharge', null, {
        charges: ids.length,
        amountPaise: rows.reduce((s, r) => s + r.amountPaise, 0),
      });
      const out = await tx.loadingCharge.findMany({
        where: { id: { in: ids } },
        include: chargeInclude,
      });
      return out.map(toChargeDto);
    });
  }

  /** Turns down a charge waiting for approval, or withdraws an approved one nothing has been paid on. */
  async reject(user: CurrentUserContext, id: string, reason: string): Promise<LoadingChargeDto> {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      const charge = await tx.loadingCharge.findFirst({
        where: { id, tenantId: user.tenantId, ...branchScope(user.branchIds) },
      });
      if (!charge) throw new NotFoundException('Charge not found');
      if (charge.status === 'REJECTED')
        throw new BadRequestException('This charge is already rejected');
      if (charge.paidPaise > 0) {
        throw new BadRequestException(
          'Part of this charge has been paid; cancel that payment first',
        );
      }
      const updated = await tx.loadingCharge.update({
        where: { id },
        data: { status: 'REJECTED', rejectReason: reason },
        include: chargeInclude,
      });
      await this.postings.sync(
        tx,
        { tenantId: user.tenantId, userId: user.userId },
        'LOADING_CHARGE',
        id,
      );
      await this.record(tx, actor, 'loading_charge.rejected', 'LoadingCharge', id, {
        type: charge.type,
        amountPaise: charge.amountPaise,
        reason,
      });
      return toChargeDto(updated);
    });
  }

  /* ---------- Balances, statements and payments ---------- */

  /** Every agent with hub work or charges, and what is owed to them. */
  async balances(user: CurrentUserContext): Promise<LoadingAgentBalance[]> {
    const [agents, sums] = await Promise.all([
      this.prisma.agent.findMany({
        where: {
          tenantId: user.tenantId,
          OR: [
            { loadingCharges: { some: {} } },
            { id: { in: await this.hubAgentIds(user.tenantId) } },
          ],
        },
        select: { id: true, name: true, phone: true, loadingBillingCycle: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.loadingCharge.groupBy({
        by: ['agentId', 'status'],
        where: { tenantId: user.tenantId, status: { in: ['PENDING', 'APPROVED'] } },
        _sum: { amountPaise: true, paidPaise: true },
        _count: { _all: true },
      }),
    ]);
    return agents.map((a) => {
      const approved = sums.find((s) => s.agentId === a.id && s.status === 'APPROVED');
      const pending = sums.find((s) => s.agentId === a.id && s.status === 'PENDING');
      const approvedPaise = approved?._sum.amountPaise ?? 0;
      const paidPaise = approved?._sum.paidPaise ?? 0;
      return {
        agent: { id: a.id, name: a.name, phone: a.phone },
        billingCycle: a.loadingBillingCycle,
        approvedPaise,
        paidPaise,
        balancePaise: approvedPaise - paidPaise,
        pendingCount: pending?._count._all ?? 0,
        pendingPaise: pending?._sum.amountPaise ?? 0,
      };
    });
  }

  private async hubAgentIds(tenantId: string): Promise<string[]> {
    const hubs = await this.prisma.hub.findMany({
      where: { tenantId },
      select: { agentIds: true },
    });
    return [...new Set(hubs.flatMap((h) => h.agentIds))];
  }

  /**
   * One agent's statement for a period: what was owed at the start, approved charges and
   * payments in the period, and what is owed at the end.
   */
  async statement(
    tenantId: string,
    agentId: string,
    from: string,
    to: string,
  ): Promise<LoadingStatement> {
    const agent = await this.prisma.agent.findFirst({
      where: { id: agentId, tenantId },
      select: { id: true, name: true, phone: true, loadingBillingCycle: true },
    });
    if (!agent) throw new NotFoundException('Agent not found');
    const start = new Date(`${from}T00:00:00Z`);
    const end = new Date(`${to}T00:00:00Z`);
    const [before, paidBefore, charges, payments, pending] = await Promise.all([
      this.prisma.loadingCharge.aggregate({
        where: { tenantId, agentId, status: 'APPROVED', chargedOn: { lt: start } },
        _sum: { amountPaise: true },
      }),
      this.prisma.loadingPayment.aggregate({
        where: { tenantId, agentId, cancelledAt: null, paidOn: { lt: start } },
        _sum: { amountPaise: true },
      }),
      this.prisma.loadingCharge.findMany({
        where: { tenantId, agentId, status: 'APPROVED', chargedOn: { gte: start, lte: end } },
        include: chargeInclude,
        orderBy: [{ chargedOn: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.loadingPayment.findMany({
        where: { tenantId, agentId, paidOn: { gte: start, lte: end } },
        orderBy: [{ paidOn: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.loadingCharge.findMany({
        where: { tenantId, agentId, status: 'PENDING' },
        include: chargeInclude,
        orderBy: { chargedOn: 'asc' },
      }),
    ]);

    const openingPaise = (before._sum.amountPaise ?? 0) - (paidBefore._sum.amountPaise ?? 0);
    const entries = [
      ...charges.map((c) => ({
        date: isoDate(c.chargedOn),
        order: c.createdAt.getTime(),
        kind: 'CHARGE' as const,
        id: c.id,
        description: [
          c.type,
          c.load
            ? `${c.load.number}${c.load.trainNumber ? ` (train ${c.load.trainNumber})` : ''}`
            : c.dispatch?.number,
          c.note,
        ]
          .filter(Boolean)
          .join(' · '),
        chargePaise: c.amountPaise,
        paymentPaise: 0,
      })),
      ...payments
        .filter((p) => !p.cancelledAt)
        .map((p) => ({
          date: isoDate(p.paidOn),
          order: p.createdAt.getTime(),
          kind: 'PAYMENT' as const,
          id: p.id,
          description: ['Payment', p.mode.replace('_', ' ').toLowerCase(), p.reference]
            .filter(Boolean)
            .join(' · '),
          chargePaise: 0,
          paymentPaise: p.amountPaise,
        })),
    ].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);

    let running = openingPaise;
    const lines: LoadingStatementLine[] = entries.map(({ order: _order, ...e }) => {
      running += e.chargePaise - e.paymentPaise;
      return { ...e, balancePaise: running };
    });
    const byType = new Map<string, number>();
    for (const c of charges) byType.set(c.type, (byType.get(c.type) ?? 0) + c.amountPaise);

    return {
      agent: { id: agent.id, name: agent.name, phone: agent.phone },
      billingCycle: agent.loadingBillingCycle,
      from,
      to,
      openingPaise,
      closingPaise: running,
      lines,
      byType: [...byType].map(([type, amountPaise]) => ({ type, amountPaise })),
      pending: pending.map(toChargeDto),
      payments: payments.map(toPaymentDto),
    };
  }

  async setBillingCycle(user: CurrentUserContext, agentId: string, cycle: BillingCycle) {
    const agent = await this.prisma.agent.findFirst({
      where: { id: agentId, tenantId: user.tenantId },
    });
    if (!agent) throw new NotFoundException('Agent not found');
    await this.prisma.agent.update({
      where: { id: agentId },
      data: { loadingBillingCycle: cycle },
    });
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      action: 'agent.loading_billing_cycle',
      entityType: 'Agent',
      entityId: agentId,
      data: { from: agent.loadingBillingCycle, to: cycle },
    });
  }

  /** Records money paid to the agent; it settles their oldest approved charges first. */
  async recordPayment(
    user: CurrentUserContext,
    input: LoadingPaymentInput,
  ): Promise<LoadingPaymentDto> {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      const agent = await tx.agent.findFirst({
        where: { id: input.agentId, tenantId: user.tenantId },
      });
      if (!agent) throw new NotFoundException('Agent not found');
      const open = await tx.loadingCharge.findMany({
        where: {
          tenantId: user.tenantId,
          agentId: agent.id,
          status: 'APPROVED',
          paidPaise: { lt: tx.loadingCharge.fields.amountPaise },
        },
        orderBy: [{ chargedOn: 'asc' }, { createdAt: 'asc' }],
      });
      const owed = open.reduce((s, c) => s + c.amountPaise - c.paidPaise, 0);
      if (input.amountPaise > owed) {
        throw new BadRequestException(
          `That is more than the ${formatInr(owed)} owed to ${agent.name} for approved charges`,
        );
      }
      const split = allocateOldestFirst(
        open.map((c) => ({ id: c.id, owedPaise: c.amountPaise - c.paidPaise })),
        input.amountPaise,
      );
      const payment = await tx.loadingPayment.create({
        data: {
          tenantId: user.tenantId,
          agentId: agent.id,
          amountPaise: input.amountPaise,
          paidOn: new Date(input.paidOn),
          mode: input.mode,
          reference: input.reference ?? null,
          note: input.note ?? null,
          createdById: user.userId,
          createdByName: actor.name,
        },
      });
      for (const [chargeId, amountPaise] of split) {
        await tx.loadingPaymentAllocation.create({
          data: { paymentId: payment.id, chargeId, amountPaise },
        });
        await tx.loadingCharge.update({
          where: { id: chargeId },
          data: { paidPaise: { increment: amountPaise } },
        });
      }
      await this.postings.sync(
        tx,
        { tenantId: user.tenantId, userId: user.userId },
        'LOADING_PAYMENT',
        payment.id,
      );
      await this.record(tx, actor, 'loading_payment.created', 'LoadingPayment', payment.id, {
        agent: agent.name,
        amountPaise: input.amountPaise,
        mode: input.mode,
        reference: input.reference,
        charges: split.size,
      });
      return toPaymentDto(payment);
    });
  }

  /** A payment entered by mistake: its charges are owed again. */
  async cancelPayment(
    user: CurrentUserContext,
    id: string,
    reason: string,
  ): Promise<LoadingPaymentDto> {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      const payment = await tx.loadingPayment.findFirst({
        where: { id, tenantId: user.tenantId },
        include: { allocations: true },
      });
      if (!payment) throw new NotFoundException('Payment not found');
      if (payment.cancelledAt) throw new BadRequestException('This payment is already cancelled');
      for (const a of payment.allocations) {
        await tx.loadingCharge.update({
          where: { id: a.chargeId },
          data: { paidPaise: { decrement: a.amountPaise } },
        });
      }
      const updated = await tx.loadingPayment.update({
        where: { id },
        data: { cancelledAt: new Date(), cancelReason: reason },
      });
      await this.postings.sync(
        tx,
        { tenantId: user.tenantId, userId: user.userId },
        'LOADING_PAYMENT',
        id,
      );
      await this.record(tx, actor, 'loading_payment.cancelled', 'LoadingPayment', id, {
        amountPaise: payment.amountPaise,
        reason,
      });
      return toPaymentDto(updated);
    });
  }

  /* ---------- Agent area ---------- */

  /** A loading agent's own charges, payments and balance. */
  async mine(user: CurrentUserContext) {
    const actor = await this.events.actorFor(user, 'AGENT');
    if (!actor.agentId) throw new ForbiddenException('Your login is not linked to an agent');
    const [charges, payments, types] = await Promise.all([
      this.prisma.loadingCharge.findMany({
        where: { tenantId: user.tenantId, agentId: actor.agentId },
        include: chargeInclude,
        orderBy: [{ chargedOn: 'desc' }, { createdAt: 'desc' }],
        take: 200,
      }),
      this.prisma.loadingPayment.findMany({
        where: { tenantId: user.tenantId, agentId: actor.agentId, cancelledAt: null },
        orderBy: { paidOn: 'desc' },
        take: 50,
      }),
      this.types(user.tenantId),
    ]);
    const approved = charges.filter((c) => c.status === 'APPROVED');
    return {
      agentId: actor.agentId,
      types,
      balancePaise: approved.reduce((s, c) => s + c.amountPaise - c.paidPaise, 0),
      pendingPaise: charges
        .filter((c) => c.status === 'PENDING')
        .reduce((s, c) => s + c.amountPaise, 0),
      charges: charges.map(toChargeDto),
      payments: payments.map(toPaymentDto),
    };
  }

  private async record(
    tx: Db,
    actor: Actor,
    action: string,
    entityType: string,
    entityId: string | null,
    data: object,
  ) {
    await this.audit.record(
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action,
        entityType,
        entityId: entityId ?? undefined,
        data: toJson({ source: actor.source, ...data }),
      },
      tx,
    );
  }
}
