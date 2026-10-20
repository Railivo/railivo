import { Injectable, NotFoundException } from '@nestjs/common';
import type { LeaseDto, LeaseholderDto, LeaseholderInput, LeaseInput } from '@railivo/shared';
import { AuditService } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { CustomFieldsService, storedValues } from '../custom-fields/custom-fields.service';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { assertStationsInTenant, leaseInclude, toLeaseDto } from './mappers';

const leaseholderInclude = {
  viaAgent: { select: { id: true, name: true } },
  leases: { include: leaseInclude, orderBy: [{ validTo: 'desc' }, { trainNumber: 'asc' }] },
} satisfies Prisma.LeaseholderInclude;

type LeaseholderRow = Prisma.LeaseholderGetPayload<{ include: typeof leaseholderInclude }>;

function toLeaseholderDto(row: LeaseholderRow): LeaseholderDto {
  return {
    id: row.id,
    name: row.name,
    contactName: row.contactName,
    phone: row.phone,
    email: row.email,
    source: row.source,
    viaAgent: row.viaAgent,
    notes: row.notes,
    isActive: row.isActive,
    customFields: storedValues(row.customFields),
    leases: row.leases.map(toLeaseDto),
  };
}

function leaseholderData(input: LeaseholderInput) {
  return {
    name: input.name,
    contactName: input.contactName ?? null,
    phone: input.phone ?? null,
    email: input.email ?? null,
    source: input.source,
    viaAgentId: input.viaAgentId ?? null,
    notes: input.notes ?? null,
    isActive: input.isActive,
  };
}

function leaseData(input: LeaseInput) {
  return {
    leaseholderId: input.leaseholderId,
    trainNumber: input.trainNumber,
    trainName: input.trainName ?? null,
    fromStationId: input.fromStationId ?? null,
    toStationId: input.toStationId ?? null,
    compartment: input.compartment ?? null,
    capacityKg: input.capacityKg ?? null,
    leaseAmountPaise: input.leaseAmountPaise == null ? null : BigInt(input.leaseAmountPaise),
    validFrom: input.validFrom ? new Date(input.validFrom) : null,
    validTo: input.validTo ? new Date(input.validTo) : null,
    notes: input.notes ?? null,
  };
}

@Injectable()
export class LeaseholdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly customFields: CustomFieldsService,
  ) {}

  async list(tenantId: string): Promise<LeaseholderDto[]> {
    const rows = await this.prisma.leaseholder.findMany({
      where: { tenantId },
      include: leaseholderInclude,
      orderBy: { name: 'asc' },
    });
    return rows.map(toLeaseholderDto);
  }

  async get(tenantId: string, id: string): Promise<LeaseholderDto> {
    const row = await this.prisma.leaseholder.findFirst({
      where: { id, tenantId },
      include: leaseholderInclude,
    });
    if (!row) throw new NotFoundException('Leaseholder not found');
    return toLeaseholderDto(row);
  }

  async create(user: CurrentUserContext, input: LeaseholderInput): Promise<LeaseholderDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      await this.assertAgentInTenant(tx, user.tenantId, input.viaAgentId);
      const customFields = await this.customFields.apply(
        user.tenantId,
        'LEASEHOLDER',
        input.customFields,
        { source: input.source },
        tx,
      );
      const created = await tx.leaseholder.create({
        data: { tenantId: user.tenantId, customFields, ...leaseholderData(input) },
        include: leaseholderInclude,
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'leaseholder.created',
          entityType: 'Leaseholder',
          entityId: created.id,
          data: leaseholderData(input),
        },
        tx,
      );
      return created;
    });
    return toLeaseholderDto(row);
  }

  async update(
    user: CurrentUserContext,
    id: string,
    input: LeaseholderInput,
  ): Promise<LeaseholderDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const before = await tx.leaseholder.findFirst({ where: { id, tenantId: user.tenantId } });
      if (!before) throw new NotFoundException('Leaseholder not found');
      await this.assertAgentInTenant(tx, user.tenantId, input.viaAgentId);
      const customFields = await this.customFields.apply(
        user.tenantId,
        'LEASEHOLDER',
        input.customFields,
        { source: input.source },
        tx,
      );
      const updated = await tx.leaseholder.update({
        where: { id },
        data: { ...leaseholderData(input), customFields },
        include: leaseholderInclude,
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'leaseholder.updated',
          entityType: 'Leaseholder',
          entityId: id,
          data: {
            before: {
              name: before.name,
              contactName: before.contactName,
              phone: before.phone,
              email: before.email,
              source: before.source,
              viaAgentId: before.viaAgentId,
              notes: before.notes,
              isActive: before.isActive,
            },
            after: leaseholderData(input),
          },
        },
        tx,
      );
      return updated;
    });
    return toLeaseholderDto(row);
  }

  async createLease(user: CurrentUserContext, input: LeaseInput): Promise<LeaseDto> {
    const lease = await this.prisma.$transaction(async (tx) => {
      await this.assertLeaseRefs(tx, user.tenantId, input);
      const created = await tx.lease.create({
        data: { tenantId: user.tenantId, ...leaseData(input) },
        include: leaseInclude,
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'lease.created',
          entityType: 'Lease',
          entityId: created.id,
          data: toLeaseDto(created) as unknown as Prisma.InputJsonValue,
        },
        tx,
      );
      return created;
    });
    return toLeaseDto(lease);
  }

  async updateLease(user: CurrentUserContext, id: string, input: LeaseInput): Promise<LeaseDto> {
    const lease = await this.prisma.$transaction(async (tx) => {
      const before = await tx.lease.findFirst({
        where: { id, tenantId: user.tenantId },
        include: leaseInclude,
      });
      if (!before) throw new NotFoundException('Lease not found');
      await this.assertLeaseRefs(tx, user.tenantId, input);
      const updated = await tx.lease.update({
        where: { id },
        data: leaseData(input),
        include: leaseInclude,
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'lease.updated',
          entityType: 'Lease',
          entityId: id,
          data: {
            before: toLeaseDto(before),
            after: toLeaseDto(updated),
          } as unknown as Prisma.InputJsonValue,
        },
        tx,
      );
      return updated;
    });
    return toLeaseDto(lease);
  }

  async deleteLease(user: CurrentUserContext, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const lease = await tx.lease.findFirst({
        where: { id, tenantId: user.tenantId },
        include: leaseInclude,
      });
      if (!lease) throw new NotFoundException('Lease not found');
      await tx.lease.delete({ where: { id } });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'lease.deleted',
          entityType: 'Lease',
          entityId: id,
          data: toLeaseDto(lease) as unknown as Prisma.InputJsonValue,
        },
        tx,
      );
    });
  }

  private async assertAgentInTenant(
    tx: Prisma.TransactionClient,
    tenantId: string,
    agentId: string | null | undefined,
  ) {
    if (!agentId) return;
    const agent = await tx.agent.findFirst({
      where: { id: agentId, tenantId },
      select: { id: true },
    });
    if (!agent) throw new NotFoundException('Agent not found');
  }

  private async assertLeaseRefs(tx: Prisma.TransactionClient, tenantId: string, input: LeaseInput) {
    const leaseholder = await tx.leaseholder.findFirst({
      where: { id: input.leaseholderId, tenantId },
      select: { id: true },
    });
    if (!leaseholder) throw new NotFoundException('Leaseholder not found');
    await assertStationsInTenant(tx, tenantId, [input.fromStationId, input.toStationId]);
  }
}
