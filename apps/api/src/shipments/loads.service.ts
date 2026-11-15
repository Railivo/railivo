import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  financialYear,
  type HubLoadInput,
  type LoadDto,
  type LoadInput,
  type LoadListItem,
  type LoadStatus,
  type MissedTrainInput,
  type TrainLateInput,
} from '@railivo/shared';
import { assertBranchAllowed, branchScope } from '../access/access.service';
import { PostingsService } from '../accounts/postings.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { CustomFieldsService, storedValues } from '../custom-fields/custom-fields.service';
import { Prisma } from '../generated/prisma/client';
import { HubsService } from '../hubs/hubs.service';
import { stationRefSelect, toStationRef } from '../masters/mappers';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { type Actor, ShipmentEventsService } from './shipment-events.service';

const loadInclude = {
  bilties: {
    where: { status: { not: 'CANCELLED' } },
    include: {
      destinationStation: { select: { code: true } },
      hubDispatch: { select: { number: true } },
    },
    orderBy: { number: 'asc' },
  },
} satisfies Prisma.LoadInclude;

type LoadRow = Prisma.LoadGetPayload<{ include: typeof loadInclude }>;

const biltyForStatus = { id: true, number: true, status: true, heldFrom: true } as const;

function isoDate(d: Date | null) {
  return d ? d.toISOString().slice(0, 10) : null;
}

/** Statuses of bilties that are still moving on a load (for e-way reminders). */

@Injectable()
export class LoadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly events: ShipmentEventsService,
    private readonly customFields: CustomFieldsService,
    private readonly hubs: HubsService,
    private readonly postings: PostingsService,
    private readonly notifications: NotificationsService,
  ) {}

  /* ---------- Reading ---------- */

  async list(
    tenantId: string,
    status?: LoadStatus,
    branchIds: readonly string[] = [],
    fy?: string,
  ): Promise<LoadListItem[]> {
    const loads = await this.prisma.load.findMany({
      where: {
        tenantId,
        ...branchScope(branchIds),
        ...(status ? { status } : {}),
        ...(fy ? { fy } : {}),
      },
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

  /**
   * Bilties that can go on this load: issued rail bilties not on a load, booked from the load's
   * station, or received at a hub that loads from it (docs/PLAN.md 5.5a).
   */
  async eligibleBilties(tenantId: string, loadId: string, branchIds: readonly string[] = []) {
    const load = await this.prisma.load.findFirst({
      where: { id: loadId, tenantId, ...branchScope(branchIds) },
    });
    if (!load) throw new NotFoundException('Load not found');
    const bilties = await this.prisma.bilty.findMany({
      where: { tenantId, ...this.loadableAt(load.originStationId) },
      include: {
        destinationStation: { select: { code: true } },
        hubDispatch: { select: { number: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    return bilties.map((b) => ({
      /** Came through this hub dispatch. */
      dispatchNumber: b.hubDispatch?.number ?? null,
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

  /** Bilties that may go on a load at this station. */
  private loadableAt(stationId: string): Prisma.BiltyWhereInput {
    return {
      mode: 'RAIL',
      status: 'LR_GENERATED',
      loadId: null,
      OR: [
        { originStationId: stationId, hubDispatchId: null },
        {
          hubDispatchId: { not: null },
          hubItems: {
            some: {
              receivedAt: { not: null },
              dispatch: { status: { not: 'CANCELLED' }, hub: { stationIds: { has: stationId } } },
            },
          },
        },
      ],
    };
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

          const customFields = await this.customFields.apply(
            user.tenantId,
            'LOAD',
            input.customFields,
            await this.loadScope(tx, input, branch.code),
            tx,
          );
          const load = await tx.load.create({
            data: {
              tenantId: user.tenantId,
              customFields,
              branchId: branch.id,
              fy,
              seq: seq.lastSeq,
              number,
              createdById: user.userId,
              ...this.loadData(input),
            },
            include: loadInclude,
          });
          // What the leaseholder is owed for this load, in the accounts book (decision 0032).
          await this.postings.sync(
            tx,
            { tenantId: user.tenantId, userId: user.userId },
            'LOAD_LEASE',
            load.id,
          );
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

      const branchCode = (await tx.branch.findUniqueOrThrow({ where: { id: before.branchId } }))
        .code;
      const customFields = await this.customFields.apply(
        user.tenantId,
        'LOAD',
        input.customFields,
        await this.loadScope(tx, input, branchCode),
        tx,
      );
      const updated = await tx.load.update({
        where: { id },
        data: { ...this.loadData(input), customFields },
        include: loadInclude,
      });
      // Bilties on the load carry the train number for tracking and printing.
      if (updated.trainNumber && updated.trainNumber !== before.trainNumber) {
        await tx.bilty.updateMany({
          where: { loadId: id },
          data: { vehicleNumber: updated.trainNumber },
        });
      }
      // What the leaseholder is owed for this load, in the accounts book (decision 0032).
      await this.postings.sync(
        tx,
        { tenantId: user.tenantId, userId: user.userId },
        'LOAD_LEASE',
        updated.id,
      );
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

  async addBilties(
    user: CurrentUserContext,
    id: string,
    biltyIds: string[],
    source: 'OFFICE' | 'AGENT' = 'OFFICE',
  ): Promise<LoadDto> {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, source, tx);
      const load = await this.findLoad(
        tx,
        user.tenantId,
        id,
        source === 'OFFICE' ? user.branchIds : [],
      );
      if (source === 'AGENT') await this.assertAgentStation(tx, actor, [load.originStationId]);
      if (load.status !== 'OPEN')
        throw new BadRequestException('Bilties can only be added before loading');
      await this.addTo(tx, actor, load, biltyIds);
      return this.toDto(await this.findLoad(tx, user.tenantId, id), tx);
    });
  }

  private async addTo(
    tx: Prisma.TransactionClient,
    actor: Actor,
    load: { id: string; number: string; originStationId: string; trainNumber: string | null },
    biltyIds: string[],
  ) {
    const ids = [...new Set(biltyIds)];
    const bilties = await tx.bilty.findMany({
      where: { tenantId: actor.tenantId, id: { in: ids } },
    });
    if (bilties.length !== ids.length) throw new NotFoundException('Bilty not found');
    const loadable = new Set(
      (
        await tx.bilty.findMany({
          where: { id: { in: ids }, ...this.loadableAt(load.originStationId) },
          select: { id: true },
        })
      ).map((b) => b.id),
    );
    for (const b of bilties) {
      if (b.loadId) throw new BadRequestException(`${b.number} is already on a load`);
      if (b.mode !== 'RAIL') throw new BadRequestException(`${b.number} is not a rail bilty`);
      if (!loadable.has(b.id)) {
        throw new BadRequestException(
          b.hubDispatchId
            ? `${b.number} is going through a hub: it can be loaded once the hub has it, from the hub's stations`
            : `${b.number} is not booked from this load's station`,
        );
      }
      await this.events.transition(tx, actor, b, 'MANIFESTED', `Added to ${load.number}`, {
        load: { connect: { id: load.id } },
        ...(load.trainNumber ? { vehicleNumber: load.trainNumber } : {}),
      });
    }
    await this.hubs.refreshForBilties(tx, ids);
  }

  /**
   * A load made at a hub from bilties waiting there, in one step (agent area or office).
   * It is numbered in the hub's branch.
   */
  async createHubLoad(
    user: CurrentUserContext,
    input: HubLoadInput,
    source: 'OFFICE' | 'AGENT',
  ): Promise<LoadDto> {
    const actor = await this.events.actorFor(user, source);
    const hub = await this.prisma.hub.findFirst({
      where: { id: input.hubId, tenantId: user.tenantId },
    });
    if (!hub?.isActive) throw new NotFoundException('Hub not found');
    if (source === 'AGENT' && (!actor.agentId || !hub.agentIds.includes(actor.agentId))) {
      throw new ForbiddenException('You are not a loading agent for this hub');
    }
    if (!hub.stationIds.includes(input.originStationId)) {
      throw new BadRequestException('Choose one of the hub’s stations');
    }
    const ready = await this.prisma.bilty.count({
      where: {
        tenantId: user.tenantId,
        id: { in: input.biltyIds },
        ...this.loadableAt(input.originStationId),
      },
    });
    if (ready !== new Set(input.biltyIds).size) {
      throw new BadRequestException('Some of these bilties are not waiting at the hub any more');
    }
    const load = await this.create(
      { ...user, branchIds: source === 'AGENT' ? [] : user.branchIds },
      {
        branchId: hub.branchId,
        customFields: {},
        originStationId: input.originStationId,
        destinationStationId: input.destinationStationId ?? null,
        trainNumber: input.trainNumber,
        bookingType: input.bookingType,
        leaseholderId: input.leaseholderId ?? null,
        originAgentId: source === 'AGENT' ? actor.agentId : null,
        pwbNumber: input.pwbNumber,
        notes: input.notes,
      },
    );
    return this.addBilties(user, load.id, input.biltyIds, source);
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
      await this.hubs.refreshForBilties(tx, [bilty.id]);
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
      await this.hubs.refreshForBilties(
        tx,
        bilties.map((b) => b.id),
      );
      const updated = await tx.load.update({
        where: { id },
        data: { status: 'CANCELLED' },
        include: loadInclude,
      });
      // What the leaseholder is owed for this load, in the accounts book (decision 0032).
      await this.postings.sync(
        tx,
        { tenantId: user.tenantId, userId: user.userId },
        'LOAD_LEASE',
        updated.id,
      );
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
    confirmed: string[] = [],
  ): Promise<LoadDto> {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, source, tx);
      actor.confirmed = confirmed;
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
      // What the leaseholder is owed for this load, in the accounts book (decision 0032).
      await this.postings.sync(
        tx,
        { tenantId: user.tenantId, userId: user.userId },
        'LOAD_LEASE',
        updated.id,
      );
      return this.toDto(updated, tx);
    });
  }

  /**
   * The load missed its train and goes on another (decision 0057), before it is in transit. The
   * bilties keep their status; each one's history says why, and the customers are told the new
   * train and date when messages are on. The lease is not changed here: edit the load for that.
   */
  async missedTrain(user: CurrentUserContext, id: string, input: MissedTrainInput) {
    return this.prisma.$transaction(async (tx) => {
      const load = await this.findLoad(tx, user.tenantId, id, user.branchIds);
      if (load.status !== 'OPEN' && load.status !== 'LOADED') {
        throw new BadRequestException(
          `${load.number} has already left. Only a load not yet in transit can move to another train.`,
        );
      }
      const bilties = await tx.bilty.findMany({
        where: { loadId: id, status: { not: 'CANCELLED' } },
        select: { id: true, status: true },
      });
      if (bilties.length === 0) throw new BadRequestException('There are no bilties on this load');
      const oldDate = isoDate(load.departureDate);
      if (load.trainNumber === input.trainNumber && oldDate === input.departureDate) {
        throw new BadRequestException('That is the same train and date. Choose the new train.');
      }
      const updated = await tx.load.update({
        where: { id },
        data: {
          trainNumber: input.trainNumber,
          trainName: input.trainName ?? null,
          departureDate: new Date(input.departureDate),
          expectedArrivalDate: input.expectedArrivalDate
            ? new Date(input.expectedArrivalDate)
            : null,
        },
        include: loadInclude,
      });
      await tx.bilty.updateMany({
        where: { loadId: id },
        data: { vehicleNumber: input.trainNumber },
      });
      const missed = load.trainNumber ? `train ${load.trainNumber}` : 'the train';
      const text = `Missed ${missed}${oldDate ? ` of ${oldDate}` : ''}: ${input.reason}. Now on train ${input.trainNumber} of ${input.departureDate}`;
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      for (const b of bilties) {
        await this.events.recordStep(tx, actor, b, 'Missed train', text);
        await this.notifications.queue(tx, user.tenantId, b.id, 'TRAIN_CHANGED', {
          reason: input.reason,
        });
      }
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'load.train_missed',
          entityType: 'Load',
          entityId: id,
          data: toJson({
            number: load.number,
            reason: input.reason,
            before: { trainNumber: load.trainNumber, departureDate: oldDate },
            after: { trainNumber: input.trainNumber, departureDate: input.departureDate },
          }),
        },
        tx,
      );
      return this.toDto(updated, tx);
    });
  }

  /**
   * The train is running late (decision 0058): the load gets a new expected arrival, each bilty's
   * history says why, and the customers are told the new date when messages are on.
   */
  async markLate(user: CurrentUserContext, id: string, input: TrainLateInput) {
    return this.prisma.$transaction(async (tx) => {
      const load = await this.findLoad(tx, user.tenantId, id, user.branchIds);
      if (load.status !== 'LOADED' && load.status !== 'IN_TRANSIT') {
        throw new BadRequestException(
          load.status === 'OPEN'
            ? `${load.number} isn't loaded yet. If it missed its train, use "Missed the train?".`
            : `${load.number} has already arrived`,
        );
      }
      const before = isoDate(load.expectedArrivalDate);
      if (before === input.expectedArrivalDate) {
        throw new BadRequestException('That is already the expected arrival date');
      }
      const departed = isoDate(load.departureDate);
      if (departed && input.expectedArrivalDate < departed) {
        throw new BadRequestException('Arrival can’t be before the departure date');
      }
      const updated = await tx.load.update({
        where: { id },
        data: { expectedArrivalDate: new Date(input.expectedArrivalDate) },
        include: loadInclude,
      });
      const bilties = await tx.bilty.findMany({
        where: { loadId: id, status: { in: ['HANDED_TO_RAIL', 'IN_TRANSIT'] } },
        select: { id: true, status: true },
      });
      const text = `Running late: ${input.reason}. Expected at the destination on ${input.expectedArrivalDate}${before ? ` (was ${before})` : ''}`;
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      for (const b of bilties) {
        await this.events.recordStep(tx, actor, b, 'Running late', text);
        await this.notifications.queue(tx, user.tenantId, b.id, 'TRAIN_LATE', {
          reason: input.reason,
        });
      }
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'load.late',
          entityType: 'Load',
          entityId: id,
          data: toJson({
            number: load.number,
            reason: input.reason,
            before,
            after: input.expectedArrivalDate,
          }),
        },
        tx,
      );
      return this.toDto(updated, tx);
    });
  }

  /** The train has left. Needs the train number, for tracking. */
  async markDeparted(
    user: CurrentUserContext,
    id: string,
    note: string | undefined,
    source: 'OFFICE' | 'AGENT',
    confirmed: string[] = [],
  ) {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, source, tx);
      actor.confirmed = confirmed;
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
    confirmed: string[] = [],
  ) {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, source, tx);
      actor.confirmed = confirmed;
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
    confirmed: string[] = [],
  ): Promise<LoadDto> {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, source, tx);
      actor.confirmed = confirmed;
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

  /** The agent's own stations, plus the stations of hubs they load for. */
  private async agentStationIds(db: Prisma.TransactionClient, actor: Actor): Promise<string[]> {
    if (!actor.agentId) throw new ForbiddenException('Your login is not linked to an agent');
    const [rows, hubs] = await Promise.all([
      db.agentStation.findMany({ where: { agentId: actor.agentId }, select: { stationId: true } }),
      db.hub.findMany({
        where: { tenantId: actor.tenantId, isActive: true, agentIds: { has: actor.agentId } },
        select: { stationIds: true },
      }),
    ]);
    return [...new Set([...rows.map((r) => r.stationId), ...hubs.flatMap((h) => h.stationIds)])];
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
      // Picking a lease is enough: its leaseholder is the one owed.
      input.leaseholderId = lease.leaseholderId;
    }
  }

  /** A load's own fields as custom-field formulas and conditions see them. */
  private async loadScope(db: Prisma.TransactionClient, input: LoadInput, branch: string) {
    const ids = [input.originStationId, input.destinationStationId].filter((v): v is string => !!v);
    const stations = await db.station.findMany({
      where: { id: { in: ids } },
      select: { id: true, code: true },
    });
    const code = (id?: string | null) => stations.find((st) => st.id === id)?.code ?? null;
    return {
      origin: code(input.originStationId),
      destination: code(input.destinationStationId),
      branch,
      train_number: input.trainNumber ?? null,
    };
  }

  private loadData(input: LoadInput) {
    return {
      originStationId: input.originStationId,
      destinationStationId: input.destinationStationId ?? null,
      trainNumber: input.trainNumber ?? null,
      trainName: input.trainName ?? null,
      departureDate: input.departureDate ? new Date(input.departureDate) : null,
      expectedArrivalDate: input.expectedArrivalDate ? new Date(input.expectedArrivalDate) : null,
      bookingType: input.bookingType ?? 'LEASE',
      railwayFreightPaise: input.railwayFreightPaise ?? null,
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
      expectedArrivalDate: isoDate(l.expectedArrivalDate),
      leaseholderId: l.leaseholderId,
      originAgentId: l.originAgentId,
      destinationAgentId: l.destinationAgentId,
      pwbNumber: l.pwbNumber,
      mrNumber: l.mrNumber,
      mrAmountPaise: l.mrAmountPaise,
      bookingType: l.bookingType,
      railwayFreightPaise: l.railwayFreightPaise,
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
      customFields: storedValues(l.customFields),
      id: l.id,
      number: l.number,
      status: l.status,
      branch,
      originStation: station(l.originStationId) as NonNullable<ReturnType<typeof station>>,
      destinationStation: station(l.destinationStationId),
      trainNumber: l.trainNumber,
      trainName: l.trainName,
      departureDate: isoDate(l.departureDate),
      expectedArrivalDate: isoDate(l.expectedArrivalDate),
      bookingType: l.bookingType,
      railwayFreightPaise: l.railwayFreightPaise,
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
        dispatchNumber: b.hubDispatch?.number ?? null,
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
