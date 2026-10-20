import { Injectable, NotFoundException } from '@nestjs/common';
import type { AgentDto, AgentInput } from '@railivo/shared';
import { AuditService } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { CustomFieldsService, storedValues } from '../custom-fields/custom-fields.service';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { assertStationsInTenant, stationRefSelect, toStationRef } from './mappers';

const agentInclude = {
  stations: {
    select: { station: { select: stationRefSelect } },
    orderBy: { station: { code: 'asc' } },
  },
} satisfies Prisma.AgentInclude;

type AgentRow = Prisma.AgentGetPayload<{ include: typeof agentInclude }>;

function toAgentDto(agent: AgentRow): AgentDto {
  return {
    customFields: storedValues(agent.customFields),
    id: agent.id,
    name: agent.name,
    contactName: agent.contactName,
    phone: agent.phone,
    altPhone: agent.altPhone,
    email: agent.email,
    notes: agent.notes,
    isActive: agent.isActive,
    stations: agent.stations.map(({ station }) => toStationRef(station)),
  };
}

function agentData(input: AgentInput) {
  return {
    name: input.name,
    contactName: input.contactName ?? null,
    phone: input.phone,
    altPhone: input.altPhone ?? null,
    email: input.email ?? null,
    notes: input.notes ?? null,
    isActive: input.isActive,
  };
}

/** What the audit log records about an agent before and after a change. */
function snapshot(agent: AgentRow) {
  const { stations, ...dto } = toAgentDto(agent);
  return { ...dto, stations: stations.map((station) => station.code) };
}

@Injectable()
export class AgentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly customFields: CustomFieldsService,
  ) {}

  async list(tenantId: string, stationId?: string): Promise<AgentDto[]> {
    const agents = await this.prisma.agent.findMany({
      where: { tenantId, ...(stationId ? { stations: { some: { stationId } } } : {}) },
      include: agentInclude,
      orderBy: { name: 'asc' },
    });
    return agents.map(toAgentDto);
  }

  async get(tenantId: string, id: string): Promise<AgentDto> {
    const agent = await this.prisma.agent.findFirst({
      where: { id, tenantId },
      include: agentInclude,
    });
    if (!agent) throw new NotFoundException('Agent not found');
    return toAgentDto(agent);
  }

  async create(user: CurrentUserContext, input: AgentInput): Promise<AgentDto> {
    const agent = await this.prisma.$transaction(async (tx) => {
      await assertStationsInTenant(tx, user.tenantId, input.stationIds);
      const customFields = await this.customFields.apply(
        user.tenantId,
        'AGENT',
        input.customFields,
        { stations: input.stationIds.length },
        tx,
      );
      const created = await tx.agent.create({
        data: {
          tenantId: user.tenantId,
          customFields,
          ...agentData(input),
          stations: { create: input.stationIds.map((stationId) => ({ stationId })) },
        },
        include: agentInclude,
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'agent.created',
          entityType: 'Agent',
          entityId: created.id,
          data: { name: created.name, stations: created.stations.map((s) => s.station.code) },
        },
        tx,
      );
      return created;
    });
    return toAgentDto(agent);
  }

  async update(user: CurrentUserContext, id: string, input: AgentInput): Promise<AgentDto> {
    const agent = await this.prisma.$transaction(async (tx) => {
      const before = await tx.agent.findFirst({
        where: { id, tenantId: user.tenantId },
        include: agentInclude,
      });
      if (!before) throw new NotFoundException('Agent not found');
      await assertStationsInTenant(tx, user.tenantId, input.stationIds);

      const customFields = await this.customFields.apply(
        user.tenantId,
        'AGENT',
        input.customFields,
        { stations: input.stationIds.length },
        tx,
      );
      await tx.agentStation.deleteMany({ where: { agentId: id } });
      const updated = await tx.agent.update({
        where: { id },
        data: {
          customFields,
          ...agentData(input),
          stations: { create: input.stationIds.map((stationId) => ({ stationId })) },
        },
        include: agentInclude,
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'agent.updated',
          entityType: 'Agent',
          entityId: id,
          data: { before: snapshot(before), after: snapshot(updated) },
        },
        tx,
      );
      return updated;
    });
    return toAgentDto(agent);
  }
}
