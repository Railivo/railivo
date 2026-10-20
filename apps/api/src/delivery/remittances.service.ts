import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { AgentBalance, AgentStatement, RemittanceDto, RemittanceInput } from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { toCollectionDto } from './deliveries.service';

const remittanceInclude = {
  agent: { select: { id: true, name: true } },
  _count: { select: { collections: true } },
} satisfies Prisma.RemittanceInclude;
type RemittanceRow = Prisma.RemittanceGetPayload<{ include: typeof remittanceInclude }>;

function toRemittanceDto(r: RemittanceRow): RemittanceDto {
  return {
    id: r.id,
    agent: r.agent,
    amountPaise: r.amountPaise,
    mode: r.mode,
    reference: r.reference,
    receivedOn: r.receivedOn.toISOString().slice(0, 10),
    note: r.note,
    collections: r._count.collections,
    createdByName: r.createdByName,
    createdAt: r.createdAt.toISOString(),
    cancelledAt: r.cancelledAt?.toISOString() ?? null,
    cancelReason: r.cancelReason,
  };
}

/**
 * What agents owe from To Pay they collected, and the money they send (docs/PLAN.md 5.6).
 * An agent's balance is their collections, less their service charges, not yet covered by a
 * remittance.
 */
@Injectable()
export class RemittancesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async balances(tenantId: string): Promise<AgentBalance[]> {
    const [agents, collected, unremitted, remitted] = await Promise.all([
      this.prisma.agent.findMany({
        where: { tenantId },
        select: { id: true, name: true, phone: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.collection.groupBy({
        by: ['agentId'],
        where: { tenantId, collectedBy: 'AGENT', cancelledAt: null },
        _sum: { amountPaise: true, serviceChargePaise: true },
      }),
      this.prisma.collection.groupBy({
        by: ['agentId'],
        where: { tenantId, collectedBy: 'AGENT', cancelledAt: null, remittanceId: null },
        _sum: { agentDuePaise: true },
        _min: { receivedOn: true },
      }),
      this.prisma.remittance.groupBy({
        by: ['agentId'],
        where: { tenantId, cancelledAt: null },
        _sum: { amountPaise: true },
      }),
    ]);
    return agents
      .map((agent) => this.balanceOf(agent, collected, unremitted, remitted))
      .filter((b) => b.collectedPaise > 0 || b.remittedPaise > 0)
      .sort((a, b) => b.outstandingPaise - a.outstandingPaise);
  }

  async statement(tenantId: string, agentId: string): Promise<AgentStatement> {
    const agent = await this.prisma.agent.findFirst({
      where: { id: agentId, tenantId },
      select: { id: true, name: true, phone: true },
    });
    if (!agent) throw new NotFoundException('Agent not found');
    const where = { tenantId, agentId, collectedBy: 'AGENT' as const, cancelledAt: null };
    const [collected, unremittedSum, remitted, unremitted, remittances] = await Promise.all([
      this.prisma.collection.groupBy({
        by: ['agentId'],
        where,
        _sum: { amountPaise: true, serviceChargePaise: true },
      }),
      this.prisma.collection.groupBy({
        by: ['agentId'],
        where: { ...where, remittanceId: null },
        _sum: { agentDuePaise: true },
        _min: { receivedOn: true },
      }),
      this.prisma.remittance.groupBy({
        by: ['agentId'],
        where: { tenantId, agentId, cancelledAt: null },
        _sum: { amountPaise: true },
      }),
      this.prisma.collection.findMany({
        where: { ...where, remittanceId: null },
        include: {
          bilty: { select: { number: true } },
          agent: { select: { id: true, name: true } },
        },
        orderBy: { receivedOn: 'asc' },
      }),
      this.prisma.remittance.findMany({
        where: { tenantId, agentId },
        include: remittanceInclude,
        orderBy: { receivedOn: 'desc' },
        take: 100,
      }),
    ]);
    return {
      balance: this.balanceOf(agent, collected, unremittedSum, remitted),
      unremitted: unremitted.map(toCollectionDto),
      remittances: remittances.map(toRemittanceDto),
    };
  }

  /** Records money received from an agent, settling the collections it covers. */
  async create(user: CurrentUserContext, input: RemittanceInput): Promise<RemittanceDto> {
    return this.prisma.$transaction(async (tx) => {
      const agent = await tx.agent.findFirst({
        where: { id: input.agentId, tenantId: user.tenantId },
      });
      if (!agent) throw new NotFoundException('Agent not found');
      const ids = [...new Set(input.collectionIds)];
      const collections = await tx.collection.findMany({
        where: {
          id: { in: ids },
          tenantId: user.tenantId,
          agentId: agent.id,
          collectedBy: 'AGENT',
          cancelledAt: null,
          remittanceId: null,
        },
      });
      if (collections.length !== ids.length) {
        throw new BadRequestException(
          'Some of the ticked payments are not this agent’s, are cancelled or were already settled',
        );
      }
      const due = collections.reduce((sum, c) => sum + c.agentDuePaise, 0);
      if (input.amountPaise !== due) {
        throw new BadRequestException(
          `The ticked payments add up to ₹${(due / 100).toFixed(2)}. Enter that amount, or tick the payments this money covers.`,
        );
      }
      const me = await tx.user.findUnique({ where: { id: user.userId }, select: { name: true } });
      const created = await tx.remittance.create({
        data: {
          tenantId: user.tenantId,
          agentId: agent.id,
          amountPaise: input.amountPaise,
          mode: input.mode,
          reference: input.reference ?? null,
          receivedOn: new Date(input.receivedOn),
          note: input.note ?? null,
          createdById: user.userId,
          createdByName: me?.name ?? null,
        },
      });
      await tx.collection.updateMany({
        where: { id: { in: ids } },
        data: { remittanceId: created.id },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'remittance.recorded',
          entityType: 'Remittance',
          entityId: created.id,
          data: toJson({
            agent: agent.name,
            amountPaise: input.amountPaise,
            collections: ids.length,
          }),
        },
        tx,
      );
      return toRemittanceDto(
        await tx.remittance.findUniqueOrThrow({
          where: { id: created.id },
          include: remittanceInclude,
        }),
      );
    });
  }

  /** Undoes a remittance entered by mistake; its collections become due again. */
  async cancel(user: CurrentUserContext, id: string, reason: string) {
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.remittance.findFirst({ where: { id, tenantId: user.tenantId } });
      if (!r) throw new NotFoundException('Remittance not found');
      if (r.cancelledAt) throw new BadRequestException('This remittance is already cancelled');
      await tx.collection.updateMany({ where: { remittanceId: id }, data: { remittanceId: null } });
      await tx.remittance.update({
        where: { id },
        data: { cancelledAt: new Date(), cancelReason: reason },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'remittance.cancelled',
          entityType: 'Remittance',
          entityId: id,
          data: toJson({ amountPaise: r.amountPaise, reason }),
        },
        tx,
      );
    });
  }

  private balanceOf(
    agent: { id: string; name: string; phone: string },
    collected: {
      agentId: string | null;
      _sum: { amountPaise: number | null; serviceChargePaise: number | null };
    }[],
    unremitted: {
      agentId: string | null;
      _sum: { agentDuePaise: number | null };
      _min: { receivedOn: Date | null };
    }[],
    remitted: { agentId: string; _sum: { amountPaise: number | null } }[],
  ): AgentBalance {
    const c = collected.find((x) => x.agentId === agent.id);
    const u = unremitted.find((x) => x.agentId === agent.id);
    const r = remitted.find((x) => x.agentId === agent.id);
    return {
      agent,
      collectedPaise: c?._sum.amountPaise ?? 0,
      serviceChargePaise: c?._sum.serviceChargePaise ?? 0,
      remittedPaise: r?._sum.amountPaise ?? 0,
      outstandingPaise: u?._sum.agentDuePaise ?? 0,
      oldestUnremittedOn: u?._min.receivedOn?.toISOString().slice(0, 10) ?? null,
    };
  }
}
