import { Injectable, NotFoundException } from '@nestjs/common';
import {
  calculateFreight,
  type ParsedRateChart,
  parseRateChart,
  type RateDto,
  type RateImportPreview,
  type RateInput,
  type RateQuote,
} from '@railivo/shared';
import { type AuditEntry, AuditService } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import {
  assertStationsInTenant,
  findOrCreateCity,
  rethrowUnique,
  stationRefSelect,
  toStationRef,
} from '../masters/mappers';
import { PrismaService } from '../prisma/prisma.service';

const rateInclude = {
  origin: { select: stationRefSelect },
  destination: { select: stationRefSelect },
} satisfies Prisma.RateInclude;

type RateRow = Prisma.RateGetPayload<{ include: typeof rateInclude }>;

function toRateDto(rate: RateRow): RateDto {
  return {
    id: rate.id,
    origin: toStationRef(rate.origin),
    destination: toStationRef(rate.destination),
    ratePerKgPaise: rate.ratePerKgPaise,
    costPerKgPaise: rate.costPerKgPaise,
    minChargePaise: rate.minChargePaise,
    isActive: rate.isActive,
    updatedAt: rate.updatedAt.toISOString(),
  };
}

/** The money fields of a rate, as recorded in the audit log. */
function values(rate: {
  ratePerKgPaise: number;
  costPerKgPaise: number | null;
  minChargePaise: number | null;
  isActive?: boolean;
}) {
  return {
    ratePerKgPaise: rate.ratePerKgPaise,
    costPerKgPaise: rate.costPerKgPaise,
    minChargePaise: rate.minChargePaise,
    ...(rate.isActive === undefined ? {} : { isActive: rate.isActive }),
  };
}

export interface RateListFilter {
  originStationId?: string;
  destinationStationId?: string;
  search?: string;
}

/** What an import would do (preview) or did (apply). */
interface ImportPlan {
  chart: ParsedRateChart;
  existingStations: Map<string, { id: string }>;
  existingRates: Map<
    string,
    {
      id: string;
      ratePerKgPaise: number;
      costPerKgPaise: number | null;
      minChargePaise: number | null;
    }
  >;
  preview: RateImportPreview;
}

@Injectable()
export class RatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(tenantId: string, filter: RateListFilter = {}): Promise<RateDto[]> {
    const term = filter.search?.trim();
    const stationMatch = term
      ? {
          OR: [
            { code: { contains: term, mode: 'insensitive' as const } },
            { name: { contains: term, mode: 'insensitive' as const } },
            { city: { name: { contains: term, mode: 'insensitive' as const } } },
          ],
        }
      : undefined;

    const rates = await this.prisma.rate.findMany({
      where: {
        tenantId,
        ...(filter.originStationId ? { originStationId: filter.originStationId } : {}),
        ...(filter.destinationStationId
          ? { destinationStationId: filter.destinationStationId }
          : {}),
        ...(stationMatch ? { OR: [{ origin: stationMatch }, { destination: stationMatch }] } : {}),
      },
      include: rateInclude,
      orderBy: [{ origin: { code: 'asc' } }, { destination: { code: 'asc' } }],
    });
    return rates.map(toRateDto);
  }

  async get(tenantId: string, id: string): Promise<RateDto> {
    const rate = await this.prisma.rate.findFirst({
      where: { id, tenantId },
      include: rateInclude,
    });
    if (!rate) throw new NotFoundException('Rate not found');
    return toRateDto(rate);
  }

  async create(user: CurrentUserContext, input: RateInput): Promise<RateDto> {
    try {
      const rate = await this.prisma.$transaction(async (tx) => {
        await assertStationsInTenant(tx, user.tenantId, [
          input.originStationId,
          input.destinationStationId,
        ]);
        const created = await tx.rate.create({
          data: {
            tenantId: user.tenantId,
            originStationId: input.originStationId,
            destinationStationId: input.destinationStationId,
            ratePerKgPaise: input.ratePerKgPaise,
            costPerKgPaise: input.costPerKgPaise ?? null,
            minChargePaise: input.minChargePaise ?? null,
            isActive: input.isActive,
          },
          include: rateInclude,
        });
        await this.audit.record(
          {
            tenantId: user.tenantId,
            actorUserId: user.userId,
            action: 'rate.created',
            entityType: 'Rate',
            entityId: created.id,
            data: {
              route: `${created.origin.code} → ${created.destination.code}`,
              after: values(created),
            },
          },
          tx,
        );
        return created;
      });
      return toRateDto(rate);
    } catch (error) {
      rethrowUnique(error, 'A rate for this route already exists. Edit that rate instead.');
    }
  }

  async update(user: CurrentUserContext, id: string, input: RateInput): Promise<RateDto> {
    try {
      const rate = await this.prisma.$transaction(async (tx) => {
        const before = await tx.rate.findFirst({ where: { id, tenantId: user.tenantId } });
        if (!before) throw new NotFoundException('Rate not found');
        await assertStationsInTenant(tx, user.tenantId, [
          input.originStationId,
          input.destinationStationId,
        ]);
        const updated = await tx.rate.update({
          where: { id },
          data: {
            originStationId: input.originStationId,
            destinationStationId: input.destinationStationId,
            ratePerKgPaise: input.ratePerKgPaise,
            costPerKgPaise: input.costPerKgPaise ?? null,
            minChargePaise: input.minChargePaise ?? null,
            isActive: input.isActive,
          },
          include: rateInclude,
        });
        await this.audit.record(
          {
            tenantId: user.tenantId,
            actorUserId: user.userId,
            action: 'rate.updated',
            entityType: 'Rate',
            entityId: id,
            data: {
              route: `${updated.origin.code} → ${updated.destination.code}`,
              before: values(before),
              after: values(updated),
            },
          },
          tx,
        );
        return updated;
      });
      return toRateDto(rate);
    } catch (error) {
      rethrowUnique(error, 'A rate for this route already exists. Edit that rate instead.');
    }
  }

  /** Rate and freight between two stations, with the agents at each end (docs/PLAN.md 5.8). */
  async quote(
    tenantId: string,
    fromCode: string,
    toCode: string,
    weightGrams: number,
  ): Promise<RateQuote> {
    const stations = await this.prisma.station.findMany({
      where: { tenantId, code: { in: [fromCode, toCode] } },
      select: {
        ...stationRefSelect,
        isActive: true,
        agents: {
          where: { agent: { isActive: true } },
          select: { agent: { select: { id: true, name: true, phone: true } } },
          orderBy: { agent: { name: 'asc' } },
        },
      },
    });
    const origin = stations.find((s) => s.code === fromCode);
    const destination = stations.find((s) => s.code === toCode);
    if (!origin) throw new NotFoundException(`No station with code ${fromCode}`);
    if (!destination) throw new NotFoundException(`No station with code ${toCode}`);

    const rate = await this.prisma.rate.findFirst({
      where: {
        tenantId,
        originStationId: origin.id,
        destinationStationId: destination.id,
        isActive: true,
      },
      select: { id: true, ratePerKgPaise: true, minChargePaise: true },
    });

    const originAgents = origin.agents.map((a) => a.agent);
    const destinationAgents = destination.agents.map((a) => a.agent);

    const problems: string[] = [];
    if (!rate) problems.push(`No rate set from ${origin.code} to ${destination.code}`);
    if (!origin.isActive) problems.push(`${origin.code} is marked inactive`);
    if (!destination.isActive) problems.push(`${destination.code} is marked inactive`);
    if (originAgents.length === 0) problems.push(`No active agent at ${origin.code}`);
    if (destinationAgents.length === 0) problems.push(`No active agent at ${destination.code}`);

    const freight = rate ? calculateFreight({ weightGrams, ...rate }) : null;

    return {
      origin: toStationRef(origin),
      destination: toStationRef(destination),
      weightGrams,
      rate,
      freight: freight && {
        chargeableKg: freight.chargeableKg,
        weightChargePaise: freight.weightChargePaise,
        freightPaise: freight.freightPaise,
        minChargeApplied: freight.minChargeApplied,
      },
      originAgents,
      destinationAgents,
      bookable: problems.length === 0,
      problems,
    };
  }

  /** Shows what importing a pasted chart would change, without changing anything. */
  async previewImport(tenantId: string, text: string): Promise<RateImportPreview> {
    return (await this.planImport(this.prisma, tenantId, text)).preview;
  }

  /** Imports a pasted chart: creates missing stations, then adds or updates rates. */
  async applyImport(user: CurrentUserContext, text: string): Promise<RateImportPreview> {
    return this.prisma.$transaction(
      async (tx) => {
        const plan = await this.planImport(tx, user.tenantId, text);
        const { chart, existingRates } = plan;

        // 1. Stations that don't exist yet (cities created as needed).
        const stationIds = new Map<string, string>(
          [...plan.existingStations].map(([code, s]) => [code, s.id]),
        );
        for (const station of chart.stations) {
          if (stationIds.has(station.code)) continue;
          const cityId = await findOrCreateCity(tx, user.tenantId, station.city);
          const created = await tx.station.create({
            data: { tenantId: user.tenantId, code: station.code, name: station.name, cityId },
            select: { id: true },
          });
          stationIds.set(station.code, created.id);
        }

        // 2. Rates: create new ones, update changed ones, leave identical ones alone.
        const audit: AuditEntry[] = [];
        const toCreate: Prisma.RateCreateManyInput[] = [];
        for (const row of chart.rates) {
          const key = `${row.originCode}>${row.destinationCode}`;
          const existing = existingRates.get(key);
          const next = importedValues(row, existing);
          const route = `${row.originCode} → ${row.destinationCode}`;

          if (!existing) {
            toCreate.push({
              tenantId: user.tenantId,
              originStationId: stationIds.get(row.originCode) as string,
              destinationStationId: stationIds.get(row.destinationCode) as string,
              ...next,
            });
            audit.push({
              tenantId: user.tenantId,
              actorUserId: user.userId,
              action: 'rate.created',
              entityType: 'Rate',
              data: { route, after: next, via: 'import' },
            });
          } else if (rateDiffers(existing, next)) {
            await tx.rate.update({ where: { id: existing.id }, data: { ...next, isActive: true } });
            audit.push({
              tenantId: user.tenantId,
              actorUserId: user.userId,
              action: 'rate.updated',
              entityType: 'Rate',
              entityId: existing.id,
              data: { route, before: values(existing), after: next, via: 'import' },
            });
          }
        }
        await tx.rate.createMany({ data: toCreate });

        audit.push({
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'rate.imported',
          entityType: 'Rate',
          data: {
            newStations: plan.preview.newStations.map((s) => s.code),
            newRates: plan.preview.newRates,
            changedRates: plan.preview.changedRates.length,
            unchangedRates: plan.preview.unchangedRates,
            skippedLines: plan.preview.skipped.length,
          },
        });
        await this.audit.recordMany(audit, tx);

        return plan.preview;
      },
      { timeout: 60_000 },
    );
  }

  private async planImport(
    db: Prisma.TransactionClient,
    tenantId: string,
    text: string,
  ): Promise<ImportPlan> {
    const chart = parseRateChart(text);
    const codes = chart.stations.map((s) => s.code);

    const stations = await db.station.findMany({
      where: { tenantId, code: { in: codes } },
      select: { id: true, code: true },
    });
    const existingStations = new Map(stations.map((s) => [s.code, { id: s.id }]));
    const codeById = new Map(stations.map((s) => [s.id, s.code]));

    const rates = stations.length
      ? await db.rate.findMany({
          where: {
            tenantId,
            originStationId: { in: stations.map((s) => s.id) },
            destinationStationId: { in: stations.map((s) => s.id) },
          },
          select: {
            id: true,
            originStationId: true,
            destinationStationId: true,
            ratePerKgPaise: true,
            costPerKgPaise: true,
            minChargePaise: true,
          },
        })
      : [];
    const existingRates = new Map(
      rates.map((r) => [
        `${codeById.get(r.originStationId)}>${codeById.get(r.destinationStationId)}`,
        r,
      ]),
    );

    const preview: RateImportPreview = {
      newStations: chart.stations.filter((s) => !existingStations.has(s.code)),
      newRates: 0,
      changedRates: [],
      unchangedRates: 0,
      skipped: chart.skipped,
      warnings: chart.warnings,
    };
    for (const row of chart.rates) {
      const existing = existingRates.get(`${row.originCode}>${row.destinationCode}`);
      if (!existing) {
        preview.newRates++;
      } else if (rateDiffers(existing, importedValues(row, existing))) {
        preview.changedRates.push({
          origin: row.originCode,
          destination: row.destinationCode,
          fromPaise: existing.ratePerKgPaise,
          toPaise: row.ratePerKgPaise,
        });
      } else {
        preview.unchangedRates++;
      }
    }

    return { chart, existingStations, existingRates, preview };
  }
}

/**
 * The values an imported row sets. A chart without cost or minimum-charge columns keeps
 * whatever an admin entered for those, instead of clearing them.
 */
function importedValues(
  row: { ratePerKgPaise: number; costPerKgPaise: number | null; minChargePaise: number | null },
  existing?: { costPerKgPaise: number | null; minChargePaise: number | null },
) {
  return {
    ratePerKgPaise: row.ratePerKgPaise,
    costPerKgPaise: row.costPerKgPaise ?? existing?.costPerKgPaise ?? null,
    minChargePaise: row.minChargePaise ?? existing?.minChargePaise ?? null,
  };
}

function rateDiffers(
  a: { ratePerKgPaise: number; costPerKgPaise: number | null; minChargePaise: number | null },
  b: { ratePerKgPaise: number; costPerKgPaise: number | null; minChargePaise: number | null },
): boolean {
  return (
    a.ratePerKgPaise !== b.ratePerKgPaise ||
    a.costPerKgPaise !== b.costPerKgPaise ||
    a.minChargePaise !== b.minChargePaise
  );
}
