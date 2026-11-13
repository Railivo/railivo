import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  LeaseCalendarDto,
  LeaseDto,
  LeaseholderDto,
  LeaseholderInput,
  LeaseInput,
} from '@railivo/shared';
import { branchScope } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { CustomFieldsService, storedValues } from '../custom-fields/custom-fields.service';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { assertStationsInTenant, leaseInclude, toLeaseDto } from './mappers';

const istDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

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

  /**
   * Lease space by day (decision 0032): for each lease valid in the window, the chargeable weight
   * of bilties on loads using it, by the load's departure date (else the day it was made).
   * Branch-limited people count their branches' loads only.
   */
  async calendar(
    user: CurrentUserContext,
    from: string,
    dayCount: number,
  ): Promise<LeaseCalendarDto> {
    const start = new Date(`${from}T00:00:00Z`);
    const days = Array.from({ length: dayCount }, (_, i) =>
      new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10),
    );
    const last = new Date(`${days[days.length - 1]}T00:00:00Z`);
    const leases = await this.prisma.lease.findMany({
      where: {
        tenantId: user.tenantId,
        leaseholder: { isActive: true },
        AND: [
          { OR: [{ validFrom: null }, { validFrom: { lte: last } }] },
          { OR: [{ validTo: null }, { validTo: { gte: start } }] },
        ],
      },
      include: { ...leaseInclude, leaseholder: { select: { id: true, name: true } } },
      orderBy: [{ trainNumber: 'asc' }, { compartment: 'asc' }],
    });
    const loads = leases.length
      ? await this.prisma.load.findMany({
          where: {
            tenantId: user.tenantId,
            leaseId: { in: leases.map((l) => l.id) },
            status: { not: 'CANCELLED' },
            ...branchScope(user.branchIds),
            OR: [
              { departureDate: { gte: start, lte: last } },
              {
                departureDate: null,
                createdAt: {
                  gte: new Date(start.getTime() - 86_400_000),
                  lt: new Date(last.getTime() + 2 * 86_400_000),
                },
              },
            ],
          },
          select: {
            leaseId: true,
            departureDate: true,
            createdAt: true,
            bilties: {
              where: { status: { not: 'CANCELLED' } },
              select: { chargeableWeightGrams: true },
            },
          },
        })
      : [];
    const booked = new Map<string, { grams: number; loads: number }>();
    for (const l of loads) {
      const day = l.departureDate
        ? l.departureDate.toISOString().slice(0, 10)
        : istDay(l.createdAt);
      const key = `${l.leaseId}|${day}`;
      const cell = booked.get(key) ?? { grams: 0, loads: 0 };
      cell.grams += l.bilties.reduce((sum, b) => sum + b.chargeableWeightGrams, 0);
      cell.loads += 1;
      booked.set(key, cell);
    }
    const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
    return {
      from,
      days,
      rows: leases.map((lease) => {
        const validFrom = iso(lease.validFrom);
        const validTo = iso(lease.validTo);
        return {
          lease: toLeaseDto(lease),
          leaseholder: lease.leaseholder,
          days: days.map((date) => {
            const cell = booked.get(`${lease.id}|${date}`);
            return {
              date,
              bookedGrams: cell?.grams ?? 0,
              loads: cell?.loads ?? 0,
              outside: (!!validFrom && date < validFrom) || (!!validTo && date > validTo),
            };
          }),
        };
      }),
    };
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
