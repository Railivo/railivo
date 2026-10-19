import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  financialYear,
  type LoadDto,
  type LoadInput,
  type LoadListItem,
  type LoadStatus,
  type OpsTasks,
} from '@railivo/shared';
import { assertBranchAllowed, branchScope } from '../access/access.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { Prisma } from '../generated/prisma/client';
import { stationRefSelect, toStationRef } from '../masters/mappers';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { type Actor, ShipmentEventsService } from './shipment-events.service';

const loadInclude = {
  bilties: {
    where: { status: { not: 'CANCELLED' } },
    include: { destinationStation: { select: { code: true } } },
    orderBy: { number: 'asc' },
  },
} satisfies Prisma.LoadInclude;

type LoadRow = Prisma.LoadGetPayload<{ include: typeof loadInclude }>;

const biltyForStatus = { id: true, number: true, status: true, heldFrom: true } as const;

function isoDate(d: Date | null) {
  return d ? d.toISOString().slice(0, 10) : null;
}

/** Statuses of bilties that are still moving on a load (for e-way reminders). */
const MOVING = ['HANDED_TO_RAIL', 'IN_TRANSIT'] as const;

@Injectable()
export class LoadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly events: ShipmentEventsService,
  ) {}

  /* ---------- Reading ---------- */

  async list(
    tenantId: string,
    status?: LoadStatus,
    branchIds: readonly string[] = [],
  ): Promise<LoadListItem[]> {
    const loads = await this.prisma.load.findMany({
      where: { tenantId, ...branchScope(branchIds), ...(status ? { status } : {}) },
      include: {
        bilties: {
          where: { status: { not: 'CANCELLED' } },
          select: { packages: true, chargeableWeightGrams: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return this.toListItems(tenantId, loads);
  }

  async get(tenantId: string, id: string, branchIds: readonly string[] = []): Promise<LoadDto> {
    const load = await this.prisma.load.findFirst({
      where: { id, tenantId, ...branchScope(branchIds) },
      include: loadInclude,
    });
    if (!load) throw new NotFoundException('Load not found');
    return this.toDto(load);
  }

  /** Bilties that can go on this load: issued, rail, from the load's station, not on a load. */
  async eligibleBilties(tenantId: string, loadId: string, branchIds: readonly string[] = []) {
    const load = await this.prisma.load.findFirst({
      where: { id: loadId, tenantId, ...branchScope(branchIds) },
    });
    if (!load) throw new NotFoundException('Load not found');
    const bilties = await this.prisma.bilty.findMany({
      where: {
        tenantId,
        mode: 'RAIL',
        status: 'LR_GENERATED',
        loadId: null,
        originStationId: load.originStationId,
      },
      include: { destinationStation: { select: { code: true } } },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    return bilties.map((b) => ({
      id: b.id,
      number: b.number,
      biltyDate: isoDate(b.biltyDate) as string,
      destination: b.destinationCity,
      destinationCode: b.destinationStation?.code ?? null,
      consigneeName: b.consigneeName,
      packages: b.packages,
      chargeableWeightGrams: b.chargeableWeightGrams,
      /** Bilties to the load's destination are listed first. */
      matchesDestination:
        !load.destinationStationId || b.destinationStationId === load.destinationStationId,
    }));
  }

  /* ---------- Creating and editing ---------- */

  async create(user: CurrentUserContext, input: LoadInput): Promise<LoadDto> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const profile = await this.settings.ensureDefaults(user.tenantId, tx);
          const branch = await tx.branch.findFirst({
            where: { id: input.branchId, tenantId: user.tenantId },
          });
          if (!branch) throw new NotFoundException('Branch not found');
          assertBranchAllowed(user, branch.id);
          await this.assertRefs(tx, user.tenantId, input);

          const fy = financialYear(input.departureDate ?? new Date());
          const seq = await tx.loadSequence.upsert({
            where: { tenantId_branchId_fy: { tenantId: user.tenantId, branchId: branch.id, fy } },
            create: { tenantId: user.tenantId, branchId: branch.id, fy, lastSeq: 1 },
            update: { lastSeq: { increment: 1 } },
          });
          const number = `${profile.tenantCode}/${branch.code}/LOAD/${fy}/${String(seq.lastSeq).padStart(4, '0')}`;

          const load = await tx.load.create({
            data: {
              tenantId: user.tenantId,
              branchId: branch.id,
              fy,
              seq: seq.lastSeq,
              number,
              createdById: user.userId,
              ...this.loadData(input),
            },
            include: loadInclude,
          });
          await this.audit.record(
            {
              tenantId: user.tenantId,
              actorUserId: user.userId,
              action: 'load.created',
              entityType: 'Load',
              entityId: load.id,
              data: toJson({ number, ...this.loadData(input) }),
            },
            tx,
          );
          return this.toDto(load, tx);
        });
      } catch (error) {
        const race =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          String(error.meta?.target ?? error.message).includes('LoadSequence');
        if (!race || attempt >= 2) throw error;
      }
    }
  }

  async update(user: CurrentUserContext, id: string, input: LoadInput): Promise<LoadDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.findLoad(tx, user.tenantId, id, user.branchIds);
      if (before.status === 'CANCELLED') throw new BadRequestException('This load is cancelled');
      if (before.branchId !== input.branchId) {
        throw new BadRequestException('The branch decides the load number and cannot be changed');
      }
      if (before.originStationId !== input.originStationId && before.status !== 'OPEN') {
        throw new BadRequestException('The loading station cannot change after loading');
      }
      if (before.originStationId !== input.originStationId) {
        const count = await tx.bilty.count({ where: { loadId: id } });
        if (count > 0)
          throw new BadRequestException('Remove the bilties first to change the loading station');
      }
      await this.assertRefs(tx, user.tenantId, input);

      const updated = await tx.load.update({
        where: { id },
        data: this.loadData(input),
        include: loadInclude,
      });
      // Bilties on the load carry the train number for tracking and printing.
      if (updated.trainNumber && updated.trainNumber !== before.trainNumber) {
        await tx.bilty.updateMany({
          where: { loadId: id },
          data: { vehicleNumber: updated.trainNumber },
        });
      }
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'load.updated',
          entityType: 'Load',
          entityId: id,
          data: toJson({
            number: before.number,
            before: this.loadSnapshot(before),
            after: this.loadSnapshot(updated),
          }),
        },
        tx,
      );
      return this.toDto(updated, tx);
    });
  }

  async addBilties(user: CurrentUserContext, id: string, biltyIds: string[]): Promise<LoadDto> {
    return this.prisma.$transaction(async (tx) => {
      const load = await this.findLoad(tx, user.tenantId, id, user.branchIds);
      if (load.status !== 'OPEN')
        throw new BadRequestException('Bilties can only be added before loading');
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      const bilties = await tx.bilty.findMany({
        where: { tenantId: user.tenantId, id: { in: biltyIds } },
      });
      if (bilties.length !== new Set(biltyIds).size) throw new NotFoundException('Bilty not found');
      for (const b of bilties) {
        if (b.loadId) throw new BadRequestException(`${b.number} is already on a load`);
        if (b.mode !== 'RAIL') throw new BadRequestException(`${b.number} is not a rail bilty`);
        if (b.originStationId !== load.originStationId) {
          throw new BadRequestException(`${b.number} is not booked from this load's station`);
        }
        await this.events.transition(tx, actor, b, 'MANIFESTED', `Added to ${load.number}`, {
          load: { connect: { id } },
          ...(load.trainNumber ? { vehicleNumber: load.trainNumber } : {}),
        });
      }
      return this.toDto(await this.findLoad(tx, user.tenantId, id, user.branchIds), tx);
    });
  }

  async removeBilty(user: CurrentUserContext, id: string, biltyId: string): Promise<LoadDto> {
    return this.prisma.$transaction(async (tx) => {
      const load = await this.findLoad(tx, user.tenantId, id, user.branchIds);
      const bilty = await tx.bilty.findFirst({
        where: { id: biltyId, tenantId: user.tenantId, loadId: id },
        select: biltyForStatus,
      });
      if (!bilty) throw new NotFoundException('That bilty is not on this load');
      if (load.status !== 'OPEN')
        throw new BadRequestException('Bilties can only be removed before loading');
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      await this.events.transition(
        tx,
        actor,
        bilty,
        'LR_GENERATED',
        `Removed from ${load.number}`,
        {
          load: { disconnect: true },
        },
      );
      return this.toDto(await this.findLoad(tx, user.tenantId, id, user.branchIds), tx);
    });
  }

  async cancel(user: CurrentUserContext, id: string): Promise<LoadDto> {
    return this.prisma.$transaction(async (tx) => {
      const load = await this.findLoad(tx, user.tenantId, id, user.branchIds);
      if (load.status !== 'OPEN')
        throw new BadRequestException('Only a load that has not been loaded can be cancelled');
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      const bilties = await tx.bilty.findMany({ where: { loadId: id }, select: biltyForStatus });
      for (const b of bilties) {
        await this.events.transition(
          tx,
          actor,
          b,
          'LR_GENERATED',
          `Load ${load.number} cancelled`,
          {
            load: { disconnect: true },
          },
        );
      }
      const updated = await tx.load.update({
        where: { id },
        data: { status: 'CANCELLED' },
        include: loadInclude,
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'load.cancelled',
          entityType: 'Load',
          entityId: id,
          data: { number: load.number },
        },
        tx,
      );
      return this.toDto(updated, tx);
    });
  }

  /* ---------- Movement ---------- */

  /** Loading reported by the leaseholder or the agent. The train number can follow. */
  async markLoaded(
    user: CurrentUserContext,
    id: string,
    reportedBy: string,
    note: string | undefined,
    source: 'OFFICE' | 'AGENT',
  ): Promise<LoadDto> {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, source, tx);
      const load = await this.findLoad(tx, user.tenantId, id, user.branchIds);
      if (source === 'AGENT') await this.assertAgentStation(tx, actor, [load.originStationId]);
      if (load.status !== 'OPEN')
        throw new BadRequestException(`${load.number} is already marked loaded`);
      const bilties = await tx.bilty.findMany({
        where: { loadId: id, status: 'MANIFESTED' },
        select: biltyForStatus,
      });
      if (bilties.length === 0)
        throw new BadRequestException('Add bilties to the load before marking it loaded');

      const text = [
        `Loaded on ${load.trainNumber ? `train ${load.trainNumber}` : 'train (number to follow)'}`,
        `reported by ${reportedBy}`,
        note,
      ]
        .filter(Boolean)
        .join('; ');
      for (const b of bilties) await this.events.transition(tx, actor, b, 'HANDED_TO_RAIL', text);
      const updated = await tx.load.update({
        where: { id },
        data: { status: 'LOADED', loadedAt: new Date(), loadedReportedBy: reportedBy },
        include: loadInclude,
      });
      await this.auditMove(tx, actor, load, 'load.loaded', { reportedBy, note });
      return this.toDto(updated, tx);
    });
  }

  /** The train has left. Needs the train number, for tracking. */
  async markDeparted(
    user: CurrentUserContext,
    id: string,
    note: string | undefined,
    source: 'OFFICE' | 'AGENT',
  ) {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, source, tx);
      const load = await this.findLoad(tx, user.tenantId, id, user.branchIds);
      if (source === 'AGENT') await this.assertAgentStation(tx, actor, [load.originStationId]);
      if (load.status !== 'LOADED')
        throw new BadRequestException(`${load.number} is not waiting to depart`);
      if (!load.trainNumber)
        throw new BadRequestException('Enter the train number before marking the load in transit');
      await this.departBilties(tx, actor, id, note);
      const updated = await tx.load.update({
        where: { id },
        data: { status: 'IN_TRANSIT', departedAt: new Date() },
        include: loadInclude,
      });
      await this.auditMove(tx, actor, load, 'load.departed', { note });
      return this.toDto(updated, tx);
    });
  }

  /** The train has reached the destination station. */
  async markArrived(
    user: CurrentUserContext,
    id: string,
    note: string | undefined,
    source: 'OFFICE' | 'AGENT',
  ) {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, source, tx);
      const load = await this.findLoad(tx, user.tenantId, id, user.branchIds);
      if (source === 'AGENT') {
        await this.assertAgentStation(tx, actor, await this.destinationsOf(load));
      }
      if (load.status !== 'LOADED' && load.status !== 'IN_TRANSIT') {
        throw new BadRequestException(`${load.number} is not on its way`);
      }
      if (!load.trainNumber) throw new BadRequestException('Enter the train number first');
      if (load.status === 'LOADED')
        await this.departBilties(tx, actor, id, 'Departure not reported separately');
      const bilties = await tx.bilty.findMany({
        where: { loadId: id, status: 'IN_TRANSIT' },
        select: biltyForStatus,
      });
      for (const b of bilties)
        await this.events.transition(tx, actor, b, 'ARRIVED_AT_DESTINATION', note);
      const updated = await tx.load.update({
        where: { id },
        data: {
          status: 'ARRIVED',
          arrivedAt: new Date(),
          departedAt: load.departedAt ?? new Date(),
        },
        include: loadInclude,
      });
      await this.auditMove(tx, actor, load, 'load.arrived', { note });
      return this.toDto(updated, tx);
    });
  }

  /** The destination agent has the parcels in hand. An agent only receives their stations' bilties. */
  async receive(
    user: CurrentUserContext,
    id: string,
    biltyIds: string[] | undefined,
    note: string | undefined,
    source: 'OFFICE' | 'AGENT',
  ): Promise<LoadDto> {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, source, tx);
      const load = await this.findLoad(tx, user.tenantId, id, user.branchIds);
      let agentStations: string[] | null = null;
      if (source === 'AGENT') agentStations = await this.agentStationIds(tx, actor);
      const bilties = await tx.bilty.findMany({
        where: {
          loadId: id,
          status: 'ARRIVED_AT_DESTINATION',
          ...(biltyIds ? { id: { in: biltyIds } } : {}),
          ...(agentStations ? { destinationStationId: { in: agentStations } } : {}),
        },
        select: biltyForStatus,
      });
      if (bilties.length === 0)
        throw new BadRequestException('There are no arrived bilties to receive');
      for (const b of bilties)
        await this.events.transition(tx, actor, b, 'RECEIVED_AT_DESTINATION', note);
      await this.auditMove(tx, actor, load, 'load.received', {
        bilties: bilties.map((b) => b.number),
        note,
      });
      return this.toDto(await this.findLoad(tx, user.tenantId, id, user.branchIds), tx);
    });
  }

  async markEwayUpdated(user: CurrentUserContext, biltyIds: string[]) {
    const bilties = await this.prisma.bilty.findMany({
      where: {
        tenantId: user.tenantId,
        ...branchScope(user.branchIds),
        id: { in: biltyIds },
        ewayBillNumber: { not: null },
      },
      select: { id: true, number: true },
    });
    if (bilties.length !== new Set(biltyIds).size) {
      throw new BadRequestException('Only bilties with an e-way bill number can be marked updated');
    }
    await this.prisma.$transaction([
      this.prisma.bilty.updateMany({
        where: { id: { in: biltyIds } },
        data: { ewayUpdatedAt: new Date() },
      }),
      this.prisma.auditLog.create({
        data: {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'bilty.eway_updated',
          entityType: 'Bilty',
          data: { bilties: bilties.map((b) => b.number) },
        },
      }),
    ]);
  }

  /* ---------- Agent area ---------- */

  /** Loads leaving from, or carrying bilties to, the agent's stations. */
  async agentLoads(user: CurrentUserContext): Promise<LoadListItem[]> {
    const actor = await this.events.actorFor(user, 'AGENT');
    const stations = await this.agentStationIds(this.prisma, actor);
    const loads = await this.prisma.load.findMany({
      where: {
        tenantId: user.tenantId,
        status: { not: 'CANCELLED' },
        OR: [
          { originStationId: { in: stations } },
          { destinationStationId: { in: stations } },
          { bilties: { some: { destinationStationId: { in: stations } } } },
        ],
      },
      include: {
        bilties: {
          where: { status: { not: 'CANCELLED' } },
          select: { packages: true, chargeableWeightGrams: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return this.toListItems(user.tenantId, loads);
  }

  /** An agent may open a load if it leaves from, or carries bilties to, one of their stations. */
  async getForAgent(user: CurrentUserContext, id: string): Promise<LoadDto> {
    const actor = await this.events.actorFor(user, 'AGENT');
    const stations = await this.agentStationIds(this.prisma, actor);
    const load = await this.findLoad(this.prisma, user.tenantId, id);
    const destinations = await this.destinationsOf(load);
    if (
      !stations.includes(load.originStationId) &&
      !destinations.some((d) => stations.includes(d))
    ) {
      throw new NotFoundException('Load not found');
    }
    return this.toDto(load);
  }

  /* ---------- Ops task lists ---------- */

  async tasks(tenantId: string, branchIds: readonly string[] = []): Promise<OpsTasks> {
    const scope = branchScope(branchIds);
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const listInclude = {
      bilties: {
        where: { status: { not: 'CANCELLED' as const } },
        select: { packages: true, chargeableWeightGrams: true },
      },
    };
    const [needsTrain, staleOpen, eway, waiting, arrived] = await Promise.all([
      this.prisma.load.findMany({
        where: { tenantId, ...scope, status: 'LOADED', trainNumber: null },
        include: listInclude,
        orderBy: { loadedAt: 'asc' },
      }),
      this.prisma.load.findMany({
        where: { tenantId, ...scope, status: 'OPEN', createdAt: { lt: dayAgo } },
        include: listInclude,
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.bilty.findMany({
        where: {
          tenantId,
          ...scope,
          status: { in: [...MOVING] },
          ewayBillNumber: { not: null },
          ewayUpdatedAt: null,
        },
        select: {
          id: true,
          number: true,
          ewayBillNumber: true,
          load: { select: { id: true, number: true } },
        },
        orderBy: { createdAt: 'asc' },
        take: 200,
      }),
      this.prisma.bilty.findMany({
        where: {
          tenantId,
          ...scope,
          mode: 'RAIL',
          status: 'LR_GENERATED',
          loadId: null,
          createdAt: { lt: dayAgo },
        },
        select: { id: true, number: true, biltyDate: true, destinationCity: true },
        orderBy: { createdAt: 'asc' },
        take: 200,
      }),
      this.prisma.bilty.findMany({
        where: { tenantId, ...scope, status: 'ARRIVED_AT_DESTINATION' },
        select: {
          id: true,
          number: true,
          destinationCity: true,
          load: { select: { arrivedAt: true } },
        },
        orderBy: { updatedAt: 'asc' },
        take: 200,
      }),
    ]);
    return {
      needsTrainNumber: await this.toListItems(tenantId, needsTrain),
      staleOpenLoads: await this.toListItems(tenantId, staleOpen),
      ewayPending: eway.map((b) => ({
        id: b.id,
        number: b.number,
        loadId: b.load?.id ?? '',
        loadNumber: b.load?.number ?? '',
        ewayBillNumber: b.ewayBillNumber as string,
      })),
      waitingForLoad: waiting.map((b) => ({
        id: b.id,
        number: b.number,
        biltyDate: isoDate(b.biltyDate) as string,
        destination: b.destinationCity,
      })),
      arrivedNotReceived: arrived.map((b) => ({
        id: b.id,
        number: b.number,
        destination: b.destinationCity,
        arrivedAt: b.load?.arrivedAt?.toISOString() ?? '',
      })),
    };
  }

  /* ---------- Helpers ---------- */

  private async departBilties(
    tx: Prisma.TransactionClient,
    actor: Actor,
    loadId: string,
    note?: string,
  ) {
    const bilties = await tx.bilty.findMany({
      where: { loadId, status: 'HANDED_TO_RAIL' },
      select: biltyForStatus,
    });
    for (const b of bilties) await this.events.transition(tx, actor, b, 'IN_TRANSIT', note);
  }

  private async findLoad(
    db: Prisma.TransactionClient,
    tenantId: string,
    id: string,
    branchIds: readonly string[] = [],
  ): Promise<LoadRow> {
    const load = await db.load.findFirst({
      where: { id, tenantId, ...branchScope(branchIds) },
      include: loadInclude,
    });
    if (!load) throw new NotFoundException('Load not found');
    return load;
  }

  private async destinationsOf(load: LoadRow): Promise<string[]> {
    const ids = new Set(
      load.bilties.map((b) => b.destinationStationId).filter((v): v is string => !!v),
    );
    if (load.destinationStationId) ids.add(load.destinationStationId);
    return [...ids];
  }

  private async agentStationIds(db: Prisma.TransactionClient, actor: Actor): Promise<string[]> {
    if (!actor.agentId) throw new ForbiddenException('Your login is not linked to an agent');
    const rows = await db.agentStation.findMany({
      where: { agentId: actor.agentId },
      select: { stationId: true },
    });
    return rows.map((r) => r.stationId);
  }

  private async assertAgentStation(
    db: Prisma.TransactionClient,
    actor: Actor,
    stationIds: string[],
  ) {
    const mine = await this.agentStationIds(db, actor);
    if (!stationIds.some((s) => mine.includes(s))) {
      throw new ForbiddenException('This load is not at one of your stations');
    }
  }

  private async assertRefs(db: Prisma.TransactionClient, tenantId: string, input: LoadInput) {
    const stationIds = [input.originStationId, input.destinationStationId].filter(
      (v): v is string => !!v,
    );
    if (
      (await db.station.count({ where: { tenantId, id: { in: stationIds } } })) !==
      stationIds.length
    ) {
      throw new NotFoundException('Station not found');
    }
    const agentIds = [input.originAgentId, input.destinationAgentId].filter(
      (v): v is string => !!v,
    );
    if (
      (await db.agent.count({ where: { tenantId, id: { in: agentIds } } })) !==
      new Set(agentIds).size
    ) {
      throw new NotFoundException('Agent not found');
    }
    if (input.leaseholderId) {
      const lh = await db.leaseholder.findFirst({ where: { id: input.leaseholderId, tenantId } });
      if (!lh) throw new NotFoundException('Leaseholder not found');
    }
    if (input.leaseId) {
      const lease = await db.lease.findFirst({ where: { id: input.leaseId, tenantId } });
      if (!lease) throw new NotFoundException('Lease not found');
      if (input.leaseholderId && lease.leaseholderId !== input.leaseholderId) {
        throw new BadRequestException('That lease belongs to a different leaseholder');
      }
    }
  }

  private loadData(input: LoadInput) {
    return {
      originStationId: input.originStationId,
      destinationStationId: input.destinationStationId ?? null,
      trainNumber: input.trainNumber ?? null,
      trainName: input.trainName ?? null,
      departureDate: input.departureDate ? new Date(input.departureDate) : null,
      leaseholderId: input.leaseholderId ?? null,
      leaseId: input.leaseId ?? null,
      originAgentId: input.originAgentId ?? null,
      destinationAgentId: input.destinationAgentId ?? null,
      pwbNumber: input.pwbNumber ?? null,
      mrNumber: input.mrNumber ?? null,
      mrAmountPaise: input.mrAmountPaise ?? null,
      notes: input.notes ?? null,
    };
  }

  private loadSnapshot(l: LoadRow) {
    return {
      trainNumber: l.trainNumber,
      departureDate: isoDate(l.departureDate),
      leaseholderId: l.leaseholderId,
      originAgentId: l.originAgentId,
      destinationAgentId: l.destinationAgentId,
      pwbNumber: l.pwbNumber,
      mrNumber: l.mrNumber,
      mrAmountPaise: l.mrAmountPaise,
    };
  }

  private async auditMove(
    tx: Prisma.TransactionClient,
    actor: Actor,
    load: LoadRow,
    action: string,
    data: object,
  ) {
    await this.audit.record(
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action,
        entityType: 'Load',
        entityId: load.id,
        data: toJson({ number: load.number, source: actor.source, ...data }),
      },
      tx,
    );
  }

  private async toListItems(
    tenantId: string,
    loads: (Prisma.LoadGetPayload<object> & {
      bilties: { packages: number; chargeableWeightGrams: number }[];
    })[],
  ): Promise<LoadListItem[]> {
    const stationIds = [
      ...new Set(
        loads
          .flatMap((l) => [l.originStationId, l.destinationStationId])
          .filter((v): v is string => !!v),
      ),
    ];
    const stations = await this.prisma.station.findMany({
      where: { tenantId, id: { in: stationIds } },
      select: { id: true, code: true },
    });
    const code = (id: string | null) => stations.find((s) => s.id === id)?.code ?? null;
    return loads.map((l) => ({
      id: l.id,
      number: l.number,
      status: l.status,
      originCode: code(l.originStationId) ?? '?',
      destinationCode: code(l.destinationStationId),
      trainNumber: l.trainNumber,
      departureDate: isoDate(l.departureDate),
      bilties: l.bilties.length,
      packages: l.bilties.reduce((s, b) => s + b.packages, 0),
      chargeableWeightGrams: l.bilties.reduce((s, b) => s + b.chargeableWeightGrams, 0),
      createdAt: l.createdAt.toISOString(),
    }));
  }

  private async toDto(l: LoadRow, db: Prisma.TransactionClient = this.prisma): Promise<LoadDto> {
    const [branch, stations, leaseholder, agents] = await Promise.all([
      db.branch.findUniqueOrThrow({ where: { id: l.branchId }, select: { id: true, code: true } }),
      db.station.findMany({
        where: {
          id: { in: [l.originStationId, l.destinationStationId].filter((v): v is string => !!v) },
        },
        select: stationRefSelect,
      }),
      l.leaseholderId
        ? db.leaseholder.findUnique({
            where: { id: l.leaseholderId },
            select: { id: true, name: true },
          })
        : null,
      db.agent.findMany({
        where: {
          id: { in: [l.originAgentId, l.destinationAgentId].filter((v): v is string => !!v) },
        },
        select: { id: true, name: true, phone: true },
      }),
    ]);
    const station = (id: string | null) => {
      const s = stations.find((x) => x.id === id);
      return s ? toStationRef(s) : null;
    };
    const agent = (id: string | null) => agents.find((a) => a.id === id) ?? null;
    return {
      id: l.id,
      number: l.number,
      status: l.status,
      branch,
      originStation: station(l.originStationId) as NonNullable<ReturnType<typeof station>>,
      destinationStation: station(l.destinationStationId),
      trainNumber: l.trainNumber,
      trainName: l.trainName,
      departureDate: isoDate(l.departureDate),
      leaseholder,
      leaseId: l.leaseId,
      originAgent: agent(l.originAgentId),
      destinationAgent: agent(l.destinationAgentId),
      pwbNumber: l.pwbNumber,
      mrNumber: l.mrNumber,
      mrAmountPaise: l.mrAmountPaise,
      loadedReportedBy: l.loadedReportedBy,
      loadedAt: l.loadedAt?.toISOString() ?? null,
      departedAt: l.departedAt?.toISOString() ?? null,
      arrivedAt: l.arrivedAt?.toISOString() ?? null,
      notes: l.notes,
      createdAt: l.createdAt.toISOString(),
      bilties: l.bilties.map((b) => ({
        id: b.id,
        number: b.number,
        status: b.status,
        destination: b.destinationCity,
        destinationCode: b.destinationStation?.code ?? null,
        consignorName: b.consignorName,
        consigneeName: b.consigneeName,
        packages: b.packages,
        chargeableWeightGrams: b.chargeableWeightGrams,
        paymentType: b.paymentType,
        balancePaise: b.balancePaise,
        ewayBillNumber: b.ewayBillNumber,
        ewayUpdatedAt: b.ewayUpdatedAt?.toISOString() ?? null,
      })),
      totals: {
        bilties: l.bilties.length,
        packages: l.bilties.reduce((s, b) => s + b.packages, 0),
        chargeableWeightGrams: l.bilties.reduce((s, b) => s + b.chargeableWeightGrams, 0),
        toPayPaise: l.bilties
          .filter((b) => b.paymentType === 'TO_PAY')
          .reduce((s, b) => s + b.balancePaise, 0),
      },
      ewayPending: l.bilties.filter((b) => b.ewayBillNumber && !b.ewayUpdatedAt).length,
    };
  }
}
