import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type AgentCommissionsDto,
  type CommissionBasis,
  type CommissionEarner,
  type CommissionOptionsDto,
  type CommissionRuleDto,
  type CommissionRuleInput,
  commissionAmount,
  commissionRateText,
  pickCommissionRule,
} from '@railivo/shared';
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
    if (rows.length) await tx.commission.createMany({ data: rows, skipDuplicates: true });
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
      })),
      months: [...months.entries()]
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([m, t]) => ({ month: m, ...t })),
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
