import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type AgentCommissionsDto,
  type CommissionBasis,
  type CommissionEarner,
  type CommissionOptionsDto,
  type CommissionPayee,
  type CommissionPaymentDto,
  type CommissionPaymentInput,
  type CommissionRuleDto,
  type CommissionRuleInput,
  type CommissionsToPayDto,
  commissionAmount,
  commissionRateText,
  payeeOf,
  pickCommissionRule,
} from '@railivo/shared';
import { PostingsService } from '../accounts/postings.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { CommissionRule, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Commissions (decision 0061): each company's own rules for what agents and staff earn on a
 * bilty, and the amounts earned when bilties are delivered.
 */
@Injectable()
export class CommissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly postings: PostingsService,
  ) {}

  /* ---------- Rules ---------- */

  async rules(tenantId: string): Promise<CommissionRuleDto[]> {
    const rows = await this.prisma.commissionRule.findMany({
      where: { tenantId },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
    });
    return this.toDtos(tenantId, rows);
  }

  /** The agents, staff and customers a rule can name. */
  async options(tenantId: string): Promise<CommissionOptionsDto> {
    const pick = { id: true, name: true } as const;
    const [agents, staff, parties] = await Promise.all([
      this.prisma.agent.findMany({
        where: { tenantId, isActive: true },
        select: pick,
        orderBy: { name: 'asc' },
      }),
      // Office people only: agent and customer logins don't book bilties.
      this.prisma.user.findMany({
        where: { tenantId, isActive: true, agentId: null, partyId: null, leaseholderId: null },
        select: pick,
        orderBy: { name: 'asc' },
      }),
      this.prisma.party.findMany({
        where: { tenantId },
        select: pick,
        orderBy: { name: 'asc' },
        take: 1000,
      }),
    ]);
    return { agents, staff, parties };
  }

  async createRule(user: CurrentUserContext, input: CommissionRuleInput) {
    await this.assertRefs(user.tenantId, input);
    const rule = await this.prisma.commissionRule.create({
      data: { tenantId: user.tenantId, ...this.data(input) },
    });
    await this.record(user, 'commission_rule.created', rule.id, { after: input });
    return (await this.toDtos(user.tenantId, [rule]))[0] as CommissionRuleDto;
  }

  /** Changes apply to bilties delivered from now on; what was already earned stays as it was. */
  async updateRule(user: CurrentUserContext, id: string, input: CommissionRuleInput) {
    const before = await this.prisma.commissionRule.findFirst({
      where: { id, tenantId: user.tenantId },
    });
    if (!before) throw new NotFoundException('Rule not found');
    await this.assertRefs(user.tenantId, input);
    const rule = await this.prisma.commissionRule.update({ where: { id }, data: this.data(input) });
    await this.record(user, 'commission_rule.updated', id, {
      before: {
        name: before.name,
        earner: before.earner,
        earnerId: before.earnerId,
        partyId: before.partyId,
        basis: before.basis,
        value: before.value,
        isActive: before.isActive,
      },
      after: input,
    });
    return (await this.toDtos(user.tenantId, [rule]))[0] as CommissionRuleDto;
  }

  /* ---------- Earning ---------- */

  /**
   * Records what each earner gets on a bilty, inside the delivery's transaction. The agents are
   * those on the bilty's load; the staff member is whoever booked it. Each earns once per bilty,
   * by their most specific rule, at the rate on the day of delivery.
   */
  async earn(tx: Prisma.TransactionClient, tenantId: string, biltyId: string): Promise<void> {
    const rules = await tx.commissionRule.findMany({ where: { tenantId, isActive: true } });
    if (rules.length === 0) return;
    const b = await tx.bilty.findFirstOrThrow({
      where: { id: biltyId, tenantId },
      select: {
        branchId: true,
        createdById: true,
        billTo: true,
        consignorPartyId: true,
        consigneePartyId: true,
        freightPaise: true,
        chargeableWeightGrams: true,
        packages: true,
        load: { select: { originAgentId: true, destinationAgentId: true } },
      },
    });
    const partyId = b.billTo === 'CONSIGNOR' ? b.consignorPartyId : b.consigneePartyId;
    const who: { earner: CommissionEarner; earnerId: string | null | undefined }[] = [
      { earner: 'ORIGIN_AGENT', earnerId: b.load?.originAgentId },
      { earner: 'DESTINATION_AGENT', earnerId: b.load?.destinationAgentId },
      { earner: 'STAFF', earnerId: b.createdById },
    ];
    const rows: Prisma.CommissionCreateManyInput[] = [];
    for (const w of who) {
      if (!w.earnerId) continue;
      const rule = pickCommissionRule(rules, { earner: w.earner, earnerId: w.earnerId, partyId });
      if (!rule) continue;
      const amountPaise = commissionAmount(rule.basis as CommissionBasis, rule.value, b);
      if (amountPaise <= 0) continue;
      const named =
        w.earner === 'STAFF'
          ? await tx.user.findFirst({
              where: { id: w.earnerId, tenantId },
              select: { name: true },
            })
          : await tx.agent.findFirst({
              where: { id: w.earnerId, tenantId },
              select: { name: true },
            });
      if (!named) continue;
      rows.push({
        tenantId,
        biltyId,
        branchId: b.branchId,
        ruleId: rule.id,
        ruleName: rule.name,
        earner: w.earner,
        earnerId: w.earnerId,
        earnerName: named.name,
        rateText: commissionRateText(rule.basis as CommissionBasis, rule.value),
        amountPaise,
      });
    }
    // Each one is an expense owed to its earner, in the accounts book (decision 0065).
    for (const data of rows) {
      const made = await tx.commission.create({ data });
      await this.postings.sync(tx, { tenantId, userId: null }, 'COMMISSION', made.id);
    }
  }

  /* ---------- An agent's own (decision 0064) ---------- */

  /** What one agent earned in a month, bilty by bilty, and their last 12 months' totals. */
  async forAgent(tenantId: string, agentId: string, month: string): Promise<AgentCommissionsDto> {
    const start = (m: string) => new Date(`${m}-01T00:00:00+05:30`);
    const shift = (m: string, by: number) => {
      const [y, mo] = m.split('-').map(Number) as [number, number];
      const d = new Date(Date.UTC(y, mo - 1 + by, 1));
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    };
    const mine = {
      tenantId,
      earnerId: agentId,
      earner: { in: ['ORIGIN_AGENT', 'DESTINATION_AGENT'] },
    };
    const [rows, year] = await Promise.all([
      this.prisma.commission.findMany({
        where: { ...mine, earnedAt: { gte: start(month), lt: start(shift(month, 1)) } },
        include: { bilty: { select: { number: true } } },
        orderBy: { earnedAt: 'desc' },
        take: 1000,
      }),
      this.prisma.commission.findMany({
        where: { ...mine, earnedAt: { gte: start(shift(month, -11)), lt: start(shift(month, 1)) } },
        select: { earnedAt: true, amountPaise: true },
      }),
    ]);
    const months = new Map<string, { totalPaise: number; bilties: number }>();
    for (const c of year) {
      const m = c.earnedAt.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
      const t = months.get(m) ?? { totalPaise: 0, bilties: 0 };
      t.totalPaise += c.amountPaise;
      t.bilties += 1;
      months.set(m, t);
    }
    return {
      month,
      totalPaise: rows.reduce((s, c) => s + c.amountPaise, 0),
      rows: rows.map((c) => ({
        biltyNumber: c.bilty.number,
        earnedAt: c.earnedAt.toISOString(),
        earner: c.earner as CommissionEarner,
        rateText: c.rateText,
        amountPaise: c.amountPaise,
        paid: c.paymentId !== null,
      })),
      months: [...months.entries()]
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([m, t]) => ({ month: m, ...t })),
    };
  }

  /* ---------- Paying (decision 0065) ---------- */

  /** Unpaid commissions by person, and the latest payments. */
  async toPay(tenantId: string): Promise<CommissionsToPayDto> {
    const [unpaid, payments] = await Promise.all([
      this.prisma.commission.findMany({
        where: { tenantId, paymentId: null },
        include: { bilty: { select: { number: true } } },
        orderBy: { earnedAt: 'asc' },
        take: 5000,
      }),
      this.prisma.commissionPayment.findMany({
        where: { tenantId },
        include: { _count: { select: { commissions: true } } },
        orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }],
        take: 50,
      }),
    ]);
    const payees = new Map<string, CommissionsToPayDto['payees'][number]>();
    for (const c of unpaid) {
      const payee = payeeOf(c.earner as CommissionEarner);
      const key = `${payee}:${c.earnerId}`;
      const p = payees.get(key) ?? {
        payee,
        payeeId: c.earnerId,
        name: c.earnerName,
        unpaidPaise: 0,
        commissions: [],
      };
      p.unpaidPaise += c.amountPaise;
      p.commissions.push({
        id: c.id,
        biltyNumber: c.bilty.number,
        earnedAt: c.earnedAt.toISOString(),
        earner: c.earner as CommissionEarner,
        rateText: c.rateText,
        amountPaise: c.amountPaise,
      });
      payees.set(key, p);
    }
    return {
      payees: [...payees.values()].sort((a, b) => b.unpaidPaise - a.unpaidPaise),
      payments: payments.map((p) => this.paymentDto(p, p._count.commissions)),
    };
  }

  /**
   * Records a payment of the ticked commissions, in full, to one agent or staff member. Its amount
   * is what they add up to. Posted to the accounts book; audited.
   */
  async pay(
    user: CurrentUserContext,
    input: CommissionPaymentInput,
  ): Promise<CommissionPaymentDto> {
    return this.prisma.$transaction(async (tx) => {
      const ids = [...new Set(input.commissionIds)];
      const rows = await tx.commission.findMany({
        where: {
          tenantId: user.tenantId,
          id: { in: ids },
          paymentId: null,
          earnerId: input.payeeId,
          earner: input.payee === 'STAFF' ? 'STAFF' : { in: ['ORIGIN_AGENT', 'DESTINATION_AGENT'] },
        },
        select: { id: true, amountPaise: true, earnerName: true },
      });
      if (rows.length !== ids.length) {
        throw new BadRequestException(
          'Some of the ticked commissions are already paid or are someone else’s. Reload and try again.',
        );
      }
      const me = await tx.user.findFirst({
        where: { id: user.userId, tenantId: user.tenantId },
        select: { name: true },
      });
      const payment = await tx.commissionPayment.create({
        data: {
          tenantId: user.tenantId,
          payee: input.payee,
          payeeId: input.payeeId,
          payeeName: rows[0]?.earnerName ?? '',
          amountPaise: rows.reduce((s, r) => s + r.amountPaise, 0),
          paidOn: new Date(input.paidOn),
          mode: input.mode,
          reference: input.reference ?? null,
          note: input.note ?? null,
          createdById: user.userId,
          createdByName: me?.name ?? null,
        },
      });
      // Only those still unpaid, so two people paying at once can't both pay one commission.
      const { count } = await tx.commission.updateMany({
        where: { id: { in: ids }, paymentId: null },
        data: { paymentId: payment.id },
      });
      if (count !== ids.length)
        throw new BadRequestException('Someone else just paid some of these');
      await this.postings.sync(
        tx,
        { tenantId: user.tenantId, userId: user.userId },
        'COMMISSION_PAYMENT',
        payment.id,
      );
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'commission_payment.recorded',
          entityType: 'CommissionPayment',
          entityId: payment.id,
          data: toJson({
            payee: input.payee,
            name: payment.payeeName,
            amountPaise: payment.amountPaise,
            commissions: ids.length,
            mode: input.mode,
          }),
        },
        tx,
      );
      return this.paymentDto(payment, ids.length);
    });
  }

  /** Cancels a payment: its commissions are unpaid again and its voucher is reversed. */
  async cancelPayment(user: CurrentUserContext, id: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const p = await tx.commissionPayment.findFirst({ where: { id, tenantId: user.tenantId } });
      if (!p) throw new NotFoundException('Payment not found');
      if (p.cancelledAt) throw new BadRequestException('This payment is already cancelled');
      const cancelled = await tx.commissionPayment.update({
        where: { id },
        data: { cancelledAt: new Date(), cancelReason: reason },
      });
      const { count } = await tx.commission.updateMany({
        where: { paymentId: id },
        data: { paymentId: null },
      });
      await this.postings.sync(
        tx,
        { tenantId: user.tenantId, userId: user.userId },
        'COMMISSION_PAYMENT',
        id,
      );
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'commission_payment.cancelled',
          entityType: 'CommissionPayment',
          entityId: id,
          data: toJson({ name: p.payeeName, amountPaise: p.amountPaise, reason }),
        },
        tx,
      );
      return this.paymentDto(cancelled, count);
    });
  }

  private paymentDto(
    p: Prisma.CommissionPaymentGetPayload<object>,
    commissions: number,
  ): CommissionPaymentDto {
    return {
      id: p.id,
      payee: p.payee as CommissionPayee,
      payeeId: p.payeeId,
      name: p.payeeName,
      amountPaise: p.amountPaise,
      paidOn: p.paidOn.toISOString().slice(0, 10),
      mode: p.mode,
      reference: p.reference,
      note: p.note,
      commissions,
      createdByName: p.createdByName,
      cancelledAt: p.cancelledAt?.toISOString() ?? null,
      cancelReason: p.cancelReason,
    };
  }

  /* ---------- Helpers ---------- */

  private data(input: CommissionRuleInput) {
    return {
      name: input.name,
      earner: input.earner,
      earnerId: input.earnerId ?? null,
      partyId: input.partyId ?? null,
      basis: input.basis,
      value: input.value,
      isActive: input.isActive,
    };
  }

  /** The named agent, staff member and customer must belong to this company. */
  private async assertRefs(tenantId: string, input: CommissionRuleInput) {
    if (input.earnerId) {
      const found =
        input.earner === 'STAFF'
          ? await this.prisma.user.count({ where: { id: input.earnerId, tenantId } })
          : await this.prisma.agent.count({ where: { id: input.earnerId, tenantId } });
      if (!found) {
        throw new BadRequestException(
          input.earner === 'STAFF' ? 'Staff member not found' : 'Agent not found',
        );
      }
    }
    if (input.partyId) {
      const found = await this.prisma.party.count({ where: { id: input.partyId, tenantId } });
      if (!found) throw new BadRequestException('Customer not found');
    }
  }

  private async toDtos(tenantId: string, rows: CommissionRule[]): Promise<CommissionRuleDto[]> {
    const ids = (pick: (r: CommissionRule) => string | null) => [
      ...new Set(rows.map(pick).filter((v): v is string => !!v)),
    ];
    const pick = { id: true, name: true } as const;
    const [agents, users, parties] = await Promise.all([
      this.prisma.agent.findMany({
        where: { tenantId, id: { in: ids((r) => (r.earner === 'STAFF' ? null : r.earnerId)) } },
        select: pick,
      }),
      this.prisma.user.findMany({
        where: { tenantId, id: { in: ids((r) => (r.earner === 'STAFF' ? r.earnerId : null)) } },
        select: pick,
      }),
      this.prisma.party.findMany({
        where: { tenantId, id: { in: ids((r) => r.partyId) } },
        select: pick,
      }),
    ]);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      earner: r.earner as CommissionEarner,
      earnerRef: (r.earner === 'STAFF' ? users : agents).find((x) => x.id === r.earnerId) ?? null,
      party: parties.find((x) => x.id === r.partyId) ?? null,
      basis: r.basis as CommissionBasis,
      value: r.value,
      isActive: r.isActive,
    }));
  }

  private record(user: CurrentUserContext, action: string, id: string, data: object) {
    return this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      action,
      entityType: 'CommissionRule',
      entityId: id,
      data: toJson(data),
    });
  }
}
