import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type AgentBalance,
  type AgentStatement,
  allocateRemittance,
  can,
  formatInr,
  type RemittanceDto,
  type RemittanceInput,
} from '@railivo/shared';
import { PostingsService } from '../accounts/postings.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { toCollectionDto } from './deliveries.service';

const remittanceInclude = {
  agent: { select: { id: true, name: true } },
  _count: { select: { allocations: true } },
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
    collections: r._count.allocations,
    createdByName: r.createdByName,
    createdAt: r.createdAt.toISOString(),
    cancelledAt: r.cancelledAt?.toISOString() ?? null,
    cancelReason: r.cancelReason,
  };
}

/**
 * What agents owe from To Pay they collected, and the money they send (docs/PLAN.md 5.6).
 * An agent's balance is their collections, less their service charges, less what remittances
 * have settled. A remittance may settle collections partly (docs/decisions/0010).
 */
@Injectable()
export class RemittancesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly postings: PostingsService,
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
        where: this.unsettled({ tenantId }),
        _sum: { agentDuePaise: true, remittedPaise: true },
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
        where: this.unsettled({ tenantId, agentId }),
        _sum: { agentDuePaise: true, remittedPaise: true },
        _min: { receivedOn: true },
      }),
      this.prisma.remittance.groupBy({
        by: ['agentId'],
        where: { tenantId, agentId, cancelledAt: null },
        _sum: { amountPaise: true },
      }),
      this.prisma.collection.findMany({
        where: this.unsettled({ tenantId, agentId }),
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

  /**
   * Records money received from an agent, settling the ticked collections oldest first. Less
   * than they add up to is a part payment, which needs the agentPartPayments permission.
   */
  async create(user: CurrentUserContext, input: RemittanceInput): Promise<RemittanceDto> {
    return this.prisma.$transaction(async (tx) => {
      const agent = await tx.agent.findFirst({
        where: { id: input.agentId, tenantId: user.tenantId },
      });
      if (!agent) throw new NotFoundException('Agent not found');
      const ids = [...new Set(input.collectionIds)];
      const collections = await tx.collection.findMany({
        where: {
          ...this.unsettled({ tenantId: user.tenantId, agentId: agent.id }),
          id: { in: ids },
        },
      });
      if (collections.length !== ids.length) {
        throw new BadRequestException(
          'Some of the ticked payments are not this agent’s, are cancelled or were already settled',
        );
      }
      const { allocations, duePaise } = allocateRemittance(
        input.amountPaise,
        collections.map((c) => ({
          id: c.id,
          receivedOn: c.receivedOn.toISOString().slice(0, 10),
          remainingPaise: c.agentDuePaise - c.remittedPaise,
        })),
      );
      if (input.amountPaise > duePaise) {
        throw new BadRequestException(
          `The ticked payments add up to ${formatInr(duePaise)}. Tick the other payments this money covers.`,
        );
      }
      const part = input.amountPaise < duePaise;
      if (part && !can(user.permissions, 'agentPartPayments', 'FULL')) {
        throw new ForbiddenException(
          `The ticked payments add up to ${formatInr(duePaise)}. Accepting less needs the "Agent part payments" permission.`,
        );
      }
      if (part && !input.note) {
        throw new BadRequestException('Say why the agent is paying only part');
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
      await this.postings.sync(
        tx,
        { tenantId: user.tenantId, userId: user.userId },
        'REMITTANCE',
        created.id,
      );
      for (const a of allocations) {
        await tx.remittanceAllocation.create({
          data: {
            remittanceId: created.id,
            collectionId: a.collectionId,
            amountPaise: a.amountPaise,
          },
        });
        await tx.collection.update({
          where: { id: a.collectionId },
          data: { remittedPaise: { increment: a.amountPaise } },
        });
      }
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
            duePaise,
            partPayment: part,
            allocations,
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

  /** Undoes a remittance entered by mistake; what it settled becomes due again. */
  async cancel(user: CurrentUserContext, id: string, reason: string) {
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.remittance.findFirst({ where: { id, tenantId: user.tenantId } });
      if (!r) throw new NotFoundException('Remittance not found');
      if (r.cancelledAt) throw new BadRequestException('This remittance is already cancelled');
      const allocations = await tx.remittanceAllocation.findMany({ where: { remittanceId: id } });
      for (const a of allocations) {
        await tx.collection.update({
          where: { id: a.collectionId },
          data: { remittedPaise: { decrement: a.amountPaise } },
        });
      }
      await tx.remittance.update({
        where: { id },
        data: { cancelledAt: new Date(), cancelReason: reason },
      });
      await this.postings.sync(
        tx,
        { tenantId: user.tenantId, userId: user.userId },
        'REMITTANCE',
        id,
      );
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

  /** Active agent collections not yet fully settled by remittances. */
  private unsettled(where: { tenantId: string; agentId?: string }): Prisma.CollectionWhereInput {
    return {
      ...where,
      collectedBy: 'AGENT',
      cancelledAt: null,
      remittedPaise: { lt: this.prisma.collection.fields.agentDuePaise },
    };
  }

  private balanceOf(
    agent: { id: string; name: string; phone: string },
    collected: {
      agentId: string | null;
      _sum: { amountPaise: number | null; serviceChargePaise: number | null };
    }[],
    unremitted: {
      agentId: string | null;
      _sum: { agentDuePaise: number | null; remittedPaise: number | null };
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
      outstandingPaise: (u?._sum.agentDuePaise ?? 0) - (u?._sum.remittedPaise ?? 0),
      oldestUnremittedOn: u?._min.receivedOn?.toISOString().slice(0, 10) ?? null,
    };
  }
}
