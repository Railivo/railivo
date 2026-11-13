import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type AgreedRateDto,
  financialYear,
  type QuotationDto,
  type QuotationInput,
  type QuotationListItem,
  type QuotationStatus,
  quotationState,
} from '@railivo/shared';
import { assertBranchAllowed, branchScope } from '../access/access.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { Prisma } from '../generated/prisma/client';
import { stationRefSelect, toStationRef } from '../masters/mappers';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

type Db = Prisma.TransactionClient;
type Row = Prisma.QuotationGetPayload<{ include: { lines: true } }>;

const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** Quotations to customers, which become bilties at the agreed rate (docs/PLAN.md 5.11). */
@Injectable()
export class QuotationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  async list(
    user: CurrentUserContext,
    q: { fy?: string; partyId?: string },
  ): Promise<QuotationListItem[]> {
    const rows = await this.prisma.quotation.findMany({
      where: {
        tenantId: user.tenantId,
        ...branchScope(user.branchIds),
        ...(q.fy ? { fy: q.fy } : {}),
        ...(q.partyId ? { partyId: q.partyId } : {}),
      },
      include: { lines: { orderBy: { sortOrder: 'asc' } } },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    const counts = await this.biltyCounts(rows.map((r) => r.id));
    const now = today();
    return rows.map((r) => ({
      id: r.id,
      number: r.number,
      state: quotationState(r.status, isoDate(r.validUntil), now),
      customerName: r.customerName,
      mode: r.mode,
      quoteDate: isoDate(r.quoteDate),
      validUntil: isoDate(r.validUntil),
      routes: r.lines.map((l) => `${l.originCity} → ${l.destinationCity}`).join(', '),
      biltyCount: counts.get(r.id) ?? 0,
    }));
  }

  async get(
    tenantId: string,
    id: string,
    branchIds: readonly string[] = [],
  ): Promise<QuotationDto> {
    const q = await this.prisma.quotation.findFirst({
      where: { id, tenantId, ...branchScope(branchIds) },
      include: { lines: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!q) throw new NotFoundException('Quotation not found');
    return this.toDto(q);
  }

  async create(user: CurrentUserContext, input: QuotationInput): Promise<QuotationDto> {
    for (let attempt = 1; ; attempt++) {
      try {
        const id = await this.prisma.$transaction(async (tx) => {
          assertBranchAllowed(user, input.branchId);
          const profile = await this.settings.ensureDefaults(user.tenantId, tx);
          const branch = await tx.branch.findFirst({
            where: { id: input.branchId, tenantId: user.tenantId },
          });
          if (!branch) throw new NotFoundException('Branch not found');
          const lines = await this.lineData(tx, user.tenantId, input);
          const fy = financialYear(input.quoteDate);
          const seq = await tx.quotationSequence.upsert({
            where: { tenantId_branchId_fy: { tenantId: user.tenantId, branchId: branch.id, fy } },
            create: { tenantId: user.tenantId, branchId: branch.id, fy, lastSeq: 1 },
            update: { lastSeq: { increment: 1 } },
          });
          const number = `${profile.tenantCode}/${branch.code}/QTN/${fy}/${String(seq.lastSeq).padStart(4, '0')}`;
          const me = await tx.user.findUnique({
            where: { id: user.userId },
            select: { name: true },
          });
          const q = await tx.quotation.create({
            data: {
              tenantId: user.tenantId,
              branchId: branch.id,
              fy,
              seq: seq.lastSeq,
              number,
              ...(await this.headerData(tx, user.tenantId, input)),
              createdById: user.userId,
              createdByName: me?.name ?? null,
              lines: { create: lines },
            },
          });
          await this.record(tx, user, 'quotation.created', q.id, {
            number,
            customer: input.customerName,
          });
          return q.id;
        });
        return this.get(user.tenantId, id);
      } catch (error) {
        const race =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          String(error.meta?.target ?? error.message).includes('QuotationSequence');
        if (!race || attempt >= 2) throw error;
      }
    }
  }

  async update(user: CurrentUserContext, id: string, input: QuotationInput): Promise<QuotationDto> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.quotation.findFirst({
        where: { id, tenantId: user.tenantId, ...branchScope(user.branchIds) },
      });
      if (!before) throw new NotFoundException('Quotation not found');
      if (before.status === 'ACCEPTED' || before.status === 'DECLINED') {
        throw new BadRequestException(
          'An accepted or declined quotation cannot be changed; make a new one',
        );
      }
      if (before.branchId !== input.branchId || before.mode !== input.mode) {
        throw new BadRequestException('Branch and mode cannot change; make a new quotation');
      }
      const lines = await this.lineData(tx, user.tenantId, input);
      await tx.quotationLine.deleteMany({ where: { quotationId: id } });
      await tx.quotation.update({
        where: { id },
        data: { ...(await this.headerData(tx, user.tenantId, input)), lines: { create: lines } },
      });
      await this.record(tx, user, 'quotation.updated', id, { number: before.number });
    });
    return this.get(user.tenantId, id);
  }

  async setStatus(
    user: CurrentUserContext,
    id: string,
    status: Exclude<QuotationStatus, 'DRAFT'>,
  ): Promise<QuotationDto> {
    const q = await this.prisma.quotation.findFirst({
      where: { id, tenantId: user.tenantId, ...branchScope(user.branchIds) },
    });
    if (!q) throw new NotFoundException('Quotation not found');
    if (status === 'ACCEPTED' && isoDate(q.validUntil) < today()) {
      throw new BadRequestException('This quotation has expired; extend its validity first');
    }
    await this.prisma.quotation.update({ where: { id }, data: { status } });
    await this.record(this.prisma, user, 'quotation.status', id, {
      number: q.number,
      from: q.status,
      to: status,
    });
    return this.get(user.tenantId, id);
  }

  /** The quoted rate for a bilty made from a quotation route, checked against the bilty. */
  async rateForBilty(
    tx: Db,
    tenantId: string,
    lineId: string,
    bilty: {
      mode: string;
      rateBasis: string;
      originStationId: string | null;
      destinationStationId: string | null;
      originCity: string;
      destinationCity: string;
      biltyDate: string;
    },
  ) {
    const line = await tx.quotationLine.findFirst({
      where: { id: lineId, quotation: { tenantId } },
      include: { quotation: true },
    });
    if (!line) throw new NotFoundException('Quotation not found');
    const q = line.quotation;
    if (q.status !== 'ACCEPTED') {
      throw new BadRequestException(
        `${q.number} is not accepted; mark it accepted to use its rates`,
      );
    }
    if (bilty.biltyDate > isoDate(q.validUntil)) {
      throw new BadRequestException(`${q.number} was valid until ${isoDate(q.validUntil)}`);
    }
    const sameRoute =
      q.mode === bilty.mode &&
      (q.mode === 'RAIL'
        ? line.originStationId === bilty.originStationId &&
          line.destinationStationId === bilty.destinationStationId
        : line.originCity.toLowerCase() === bilty.originCity.toLowerCase() &&
          line.destinationCity.toLowerCase() === bilty.destinationCity.toLowerCase());
    if (!sameRoute)
      throw new BadRequestException(`This bilty's route is not the one quoted in ${q.number}`);
    if (line.rateBasis !== bilty.rateBasis) {
      throw new BadRequestException(
        `${q.number} quoted ${line.rateBasis === 'FIXED' ? 'a fixed amount' : 'a rate per kg'} for this route`,
      );
    }
    return { quotationId: q.id, line };
  }

  private async headerData(tx: Db, tenantId: string, input: QuotationInput) {
    if (input.partyId) {
      const party = await tx.party.findFirst({ where: { id: input.partyId, tenantId } });
      if (!party) throw new NotFoundException('Customer not found');
    }
    return {
      mode: input.mode,
      partyId: input.partyId ?? null,
      customerName: input.customerName,
      customerMobile: input.customerMobile ?? null,
      customerEmail: input.customerEmail ?? null,
      customerAddress: input.customerAddress ?? null,
      quoteDate: new Date(input.quoteDate),
      validUntil: new Date(input.validUntil),
      notes: input.notes ?? null,
    };
  }

  private async lineData(tx: Db, tenantId: string, input: QuotationInput) {
    const ids = input.lines
      .flatMap((l) => [l.originStationId, l.destinationStationId])
      .filter((v): v is string => !!v);
    const stations = await tx.station.findMany({
      where: { tenantId, id: { in: ids } },
      include: { city: { select: { name: true } } },
    });
    return input.lines.map((l, i) => {
      const o = stations.find((s) => s.id === l.originStationId);
      const d = stations.find((s) => s.id === l.destinationStationId);
      if (input.mode === 'RAIL' && (!o || !d)) throw new NotFoundException('Station not found');
      return {
        originStationId: input.mode === 'RAIL' ? (o?.id ?? null) : null,
        destinationStationId: input.mode === 'RAIL' ? (d?.id ?? null) : null,
        originCity: input.mode === 'RAIL' ? (o?.city.name as string) : (l.originCity as string),
        destinationCity:
          input.mode === 'RAIL' ? (d?.city.name as string) : (l.destinationCity as string),
        rateBasis: l.rateBasis,
        ratePerKgPaise: l.rateBasis === 'PER_KG' ? (l.ratePerKgPaise ?? null) : null,
        minChargePaise: l.rateBasis === 'PER_KG' ? (l.minChargePaise ?? null) : null,
        fixedAmountPaise: l.rateBasis === 'FIXED' ? (l.fixedAmountPaise ?? null) : null,
        description: l.description ?? null,
        sortOrder: i,
      };
    });
  }

  private async biltyCounts(ids: string[]) {
    const groups = await this.prisma.bilty.groupBy({
      by: ['quotationId'],
      where: { quotationId: { in: ids }, status: { not: 'CANCELLED' } },
      _count: { _all: true },
    });
    return new Map(groups.map((g) => [g.quotationId as string, g._count._all]));
  }

  private async toDto(q: Row): Promise<QuotationDto> {
    const stationIds = q.lines
      .flatMap((l) => [l.originStationId, l.destinationStationId])
      .filter((v): v is string => !!v);
    const [branch, stations, rates, counts] = await Promise.all([
      this.prisma.branch.findUniqueOrThrow({
        where: { id: q.branchId },
        select: { id: true, code: true },
      }),
      this.prisma.station.findMany({ where: { id: { in: stationIds } }, select: stationRefSelect }),
      this.prisma.rate.findMany({
        where: { tenantId: q.tenantId, isActive: true, originStationId: { in: stationIds } },
        select: { originStationId: true, destinationStationId: true, ratePerKgPaise: true },
      }),
      this.biltyCounts([q.id]),
    ]);
    const station = (id: string | null) => {
      const s = stations.find((x) => x.id === id);
      return s ? toStationRef(s) : null;
    };
    return {
      id: q.id,
      number: q.number,
      status: q.status,
      state: quotationState(q.status, isoDate(q.validUntil), today()),
      branch,
      mode: q.mode,
      partyId: q.partyId,
      customerName: q.customerName,
      customerMobile: q.customerMobile,
      customerEmail: q.customerEmail,
      customerAddress: q.customerAddress,
      quoteDate: isoDate(q.quoteDate),
      validUntil: isoDate(q.validUntil),
      notes: q.notes,
      lines: q.lines.map((l) => ({
        id: l.id,
        originStation: station(l.originStationId),
        destinationStation: station(l.destinationStationId),
        originCity: l.originCity,
        destinationCity: l.destinationCity,
        rateBasis: l.rateBasis,
        ratePerKgPaise: l.ratePerKgPaise,
        minChargePaise: l.minChargePaise,
        fixedAmountPaise: l.fixedAmountPaise,
        description: l.description,
        masterRatePerKgPaise:
          rates.find(
            (r) =>
              r.originStationId === l.originStationId &&
              r.destinationStationId === l.destinationStationId,
          )?.ratePerKgPaise ?? null,
      })),
      createdByName: q.createdByName,
      createdAt: q.createdAt.toISOString(),
      biltyCount: counts.get(q.id) ?? 0,
    };
  }

  private async record(db: Db, user: CurrentUserContext, action: string, id: string, data: object) {
    await this.audit.record(
      {
        tenantId: user.tenantId,
        actorUserId: user.userId,
        action,
        entityType: 'Quotation',
        entityId: id,
        data: toJson(data),
      },
      db,
    );
  }

  /**
   * A customer's agreed rate (decision 0030): the newest accepted quotation for the party, mode
   * and route that is valid on the date. Branch-limited users see only their branches' quotes.
   */
  async agreedRate(
    user: CurrentUserContext,
    q: {
      partyId: string;
      mode: string;
      date: string;
      originStationId: string | null;
      destinationStationId: string | null;
      originCity: string;
      destinationCity: string;
    },
  ): Promise<AgreedRateDto | null> {
    const rail = q.mode === 'RAIL';
    if (
      rail ? !q.originStationId || !q.destinationStationId : !q.originCity || !q.destinationCity
    ) {
      return null;
    }
    const day = new Date(`${q.date}T00:00:00Z`);
    const line = await this.prisma.quotationLine.findFirst({
      where: {
        quotation: {
          tenantId: user.tenantId,
          ...branchScope(user.branchIds),
          partyId: q.partyId,
          status: 'ACCEPTED',
          mode: q.mode as never,
          quoteDate: { lte: day },
          validUntil: { gte: day },
        },
        ...(rail
          ? {
              originStationId: q.originStationId,
              destinationStationId: q.destinationStationId,
            }
          : {
              originCity: { equals: q.originCity, mode: 'insensitive' as const },
              destinationCity: { equals: q.destinationCity, mode: 'insensitive' as const },
            }),
      },
      include: { quotation: true },
      orderBy: [{ quotation: { quoteDate: 'desc' } }, { quotation: { createdAt: 'desc' } }],
    });
    if (!line) return null;
    return {
      lineId: line.id,
      number: line.quotation.number,
      branchId: line.quotation.branchId,
      mode: line.quotation.mode,
      rateBasis: line.rateBasis,
      originStationId: line.originStationId,
      destinationStationId: line.destinationStationId,
      originCity: line.originCity,
      destinationCity: line.destinationCity,
      ratePerKgPaise: line.ratePerKgPaise,
      minChargePaise: line.minChargePaise,
      fixedAmountPaise: line.fixedAmountPaise,
      validUntil: isoDate(line.quotation.validUntil),
    };
  }
}
