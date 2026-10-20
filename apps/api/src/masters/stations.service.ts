import { Injectable, NotFoundException } from '@nestjs/common';
import type { StationDto, StationInput } from '@railivo/shared';
import { AuditService } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { CustomFieldsService, storedValues } from '../custom-fields/custom-fields.service';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { findOrCreateCity, rethrowUnique } from './mappers';

const stationInclude = {
  city: { select: { name: true, state: true } },
  _count: { select: { agents: { where: { agent: { isActive: true } } } } },
} satisfies Prisma.StationInclude;

type StationRow = Prisma.StationGetPayload<{ include: typeof stationInclude }>;

function toStationDto(station: StationRow): StationDto {
  return {
    id: station.id,
    code: station.code,
    name: station.name,
    city: station.city.name,
    cityId: station.cityId,
    state: station.city.state,
    isActive: station.isActive,
    podRequired: station.podRequired,
    customFields: storedValues(station.customFields),
    agentCount: station._count.agents,
  };
}

@Injectable()
export class StationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly customFields: CustomFieldsService,
  ) {}

  async list(tenantId: string, search?: string): Promise<StationDto[]> {
    const term = search?.trim();
    const stations = await this.prisma.station.findMany({
      where: {
        tenantId,
        ...(term
          ? {
              OR: [
                { code: { contains: term, mode: 'insensitive' } },
                { name: { contains: term, mode: 'insensitive' } },
                { city: { name: { contains: term, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: stationInclude,
      orderBy: [{ city: { name: 'asc' } }, { code: 'asc' }],
    });
    return stations.map(toStationDto);
  }

  async get(tenantId: string, id: string): Promise<StationDto> {
    const station = await this.prisma.station.findFirst({
      where: { id, tenantId },
      include: stationInclude,
    });
    if (!station) throw new NotFoundException('Station not found');
    return toStationDto(station);
  }

  async create(user: CurrentUserContext, input: StationInput): Promise<StationDto> {
    try {
      const station = await this.prisma.$transaction(async (tx) => {
        const cityId = await findOrCreateCity(tx, user.tenantId, input.cityName, input.state);
        const customFields = await this.customFields.apply(
          user.tenantId,
          'STATION',
          input.customFields,
          { code: input.code, city: input.cityName },
          tx,
        );
        const created = await tx.station.create({
          data: {
            tenantId: user.tenantId,
            customFields,
            code: input.code,
            name: input.name,
            cityId,
            isActive: input.isActive,
            podRequired: input.podRequired,
          },
          include: stationInclude,
        });
        await this.audit.record(
          {
            tenantId: user.tenantId,
            actorUserId: user.userId,
            action: 'station.created',
            entityType: 'Station',
            entityId: created.id,
            data: { code: created.code, name: created.name, city: input.cityName },
          },
          tx,
        );
        return created;
      });
      return toStationDto(station);
    } catch (error) {
      rethrowUnique(error, `Station code ${input.code} already exists`);
    }
  }

  async update(user: CurrentUserContext, id: string, input: StationInput): Promise<StationDto> {
    try {
      const station = await this.prisma.$transaction(async (tx) => {
        const before = await tx.station.findFirst({
          where: { id, tenantId: user.tenantId },
          include: { city: { select: { name: true } } },
        });
        if (!before) throw new NotFoundException('Station not found');

        const cityId = await findOrCreateCity(tx, user.tenantId, input.cityName, input.state);
        const customFields = await this.customFields.apply(
          user.tenantId,
          'STATION',
          input.customFields,
          { code: input.code, city: input.cityName },
          tx,
        );
        const updated = await tx.station.update({
          where: { id },
          data: {
            customFields,
            code: input.code,
            name: input.name,
            cityId,
            isActive: input.isActive,
            podRequired: input.podRequired,
          },
          include: stationInclude,
        });
        await this.audit.record(
          {
            tenantId: user.tenantId,
            actorUserId: user.userId,
            action: 'station.updated',
            entityType: 'Station',
            entityId: id,
            data: {
              before: {
                code: before.code,
                name: before.name,
                city: before.city.name,
                isActive: before.isActive,
                podRequired: before.podRequired,
              },
              after: {
                code: updated.code,
                name: updated.name,
                city: updated.city.name,
                isActive: updated.isActive,
                podRequired: updated.podRequired,
              },
            },
          },
          tx,
        );
        return updated;
      });
      return toStationDto(station);
    } catch (error) {
      rethrowUnique(error, `Station code ${input.code} already exists`);
    }
  }
}
