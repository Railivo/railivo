import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type DispatchableBilty,
  type DispatchDto,
  type DispatchInput,
  type DispatchListItem,
  type DispatchStatus,
  type DispatchUpdate,
  dispatchStatusFor,
  financialYear,
  type HubDto,
  type HubInput,
} from '@railivo/shared';
import { assertBranchAllowed, branchScope } from '../access/access.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { Prisma } from '../generated/prisma/client';
import { rethrowUnique, stationRefSelect, toStationRef } from '../masters/mappers';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { type Actor, ShipmentEventsService } from '../shipments/shipment-events.service';

type Db = Prisma.TransactionClient;

const dispatchInclude = {
  hub: true,
  agent: { select: { id: true, name: true, phone: true } },
  items: {
    orderBy: { createdAt: 'asc' },
    include: {
      bilty: {
        include: {
          originStation: { select: { code: true } },
          destinationStation: { select: { code: true } },
          load: { select: { id: true, number: true, trainNumber: true, status: true } },
        },
      },
    },
  },
} satisfies Prisma.HubDispatchInclude;
type DispatchRow = Prisma.HubDispatchGetPayload<{ include: typeof dispatchInclude }>;

const biltyForStatus = { id: true, number: true, status: true, heldFrom: true } as const;

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

/** On a load that is still a load (a cancelled load gives its bilties back). */
function isLoaded(load: { status: string } | null) {
  return !!load && load.status !== 'CANCELLED';
}

/** Loading hubs and hub dispatches (docs/PLAN.md section 5.5a). */
@Injectable()
export class HubsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly events: ShipmentEventsService,
  ) {}

  /* ---------- Hubs ---------- */

  async listHubs(tenantId: string, where: Prisma.HubWhereInput = {}): Promise<HubDto[]> {
    const hubs = await this.prisma.hub.findMany({
      where: { tenantId, ...where },
      include: { branch: { select: { id: true, code: true } } },
      orderBy: { name: 'asc' },
    });
    if (!hubs.length) return [];
    const [stations, agents, waiting] = await Promise.all([
      this.prisma.station.findMany({
        where: { tenantId, id: { in: hubs.flatMap((h) => h.stationIds) } },
        select: stationRefSelect,
      }),
      this.prisma.agent.findMany({
        where: { tenantId, id: { in: hubs.flatMap((h) => h.agentIds) } },
        select: { id: true, name: true, phone: true },
      }),
      this.prisma.hubDispatchItem.findMany({
        where: {
          dispatch: { tenantId, status: { in: ['SENT', 'RECEIVED'] } },
          bilty: { loadId: null, status: { not: 'CANCELLED' } },
        },
        select: { receivedAt: true, dispatch: { select: { hubId: true } } },
      }),
    ]);
    return hubs.map((h) => ({
      id: h.id,
      name: h.name,
      branch: h.branch,
      stations: h.stationIds
        .map((id) => stations.find((s) => s.id === id))
        .filter((s): s is NonNullable<typeof s> => !!s)
        .map(toStationRef),
      agents: h.agentIds
        .map((id) => agents.find((a) => a.id === id))
        .filter((a): a is NonNullable<typeof a> => !!a),
      notes: h.notes,
      isActive: h.isActive,
      onTheWay: waiting.filter((w) => w.dispatch.hubId === h.id && !w.receivedAt).length,
      atHub: waiting.filter((w) => w.dispatch.hubId === h.id && w.receivedAt).length,
    }));
  }

  async getHub(tenantId: string, id: string): Promise<HubDto> {
    const [hub] = await this.listHubs(tenantId, { id });
    if (!hub) throw new NotFoundException('Hub not found');
    return hub;
  }

  async createHub(user: CurrentUserContext, input: HubInput): Promise<HubDto> {
    await this.assertHubRefs(user.tenantId, input);
    try {
      const hub = await this.prisma.hub.create({
        data: { tenantId: user.tenantId, ...this.hubData(input) },
      });
      await this.recordHub(user, 'hub.created', hub.id, input);
      return this.getHub(user.tenantId, hub.id);
    } catch (error) {
      rethrowUnique(error, 'There is already a hub with this name');
    }
  }

  async updateHub(user: CurrentUserContext, id: string, input: HubInput): Promise<HubDto> {
    const before = await this.prisma.hub.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!before) throw new NotFoundException('Hub not found');
    await this.assertHubRefs(user.tenantId, input);
    try {
      await this.prisma.hub.update({ where: { id }, data: this.hubData(input) });
    } catch (error) {
      rethrowUnique(error, 'There is already a hub with this name');
    }
    await this.recordHub(user, 'hub.updated', id, input);
    return this.getHub(user.tenantId, id);
  }

  private hubData(input: HubInput) {
    return {
      name: input.name,
      branchId: input.branchId,
      stationIds: [...new Set(input.stationIds)],
      agentIds: [...new Set(input.agentIds)],
      notes: input.notes ?? null,
      isActive: input.isActive,
    };
  }

  private async assertHubRefs(tenantId: string, input: HubInput) {
    const branch = await this.prisma.branch.findFirst({ where: { id: input.branchId, tenantId } });
    if (!branch) throw new NotFoundException('Branch not found');
    const stations = new Set(input.stationIds);
    if (
      (await this.prisma.station.count({ where: { tenantId, id: { in: [...stations] } } })) !==
      stations.size
    ) {
      throw new NotFoundException('Station not found');
    }
    const agents = new Set(input.agentIds);
    if (
      (await this.prisma.agent.count({ where: { tenantId, id: { in: [...agents] } } })) !==
      agents.size
    ) {
      throw new NotFoundException('Agent not found');
    }
  }

  private async recordHub(user: CurrentUserContext, action: string, id: string, data: unknown) {
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      action,
      entityType: 'Hub',
      entityId: id,
      data: toJson(data),
    });
  }

  /* ---------- Dispatches: reading ---------- */

  async listDispatches(
    tenantId: string,
    filter: { status?: DispatchStatus; hubId?: string },
    branchIds: readonly string[] = [],
  ): Promise<DispatchListItem[]> {
    return this.toListItems(
      await this.prisma.hubDispatch.findMany({
        where: {
          tenantId,
          ...branchScope(branchIds),
          ...(filter.status ? { status: filter.status } : {}),
          ...(filter.hubId ? { hubId: filter.hubId } : {}),
        },
        include: dispatchInclude,
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    );
  }

  async getDispatch(
    tenantId: string,
    id: string,
    branchIds: readonly string[] = [],
  ): Promise<DispatchDto> {
    return this.toDto(await this.findDispatch(this.prisma, tenantId, id, branchIds));
  }

  /** Rail bilties of a branch that can be sent to a hub: issued, not on a load or dispatch. */
  async dispatchableBilties(
    tenantId: string,
    branchId: string,
    branchIds: readonly string[] = [],
  ): Promise<DispatchableBilty[]> {
    assertBranchAllowed({ branchIds }, branchId);
    const rows = await this.prisma.bilty.findMany({
      where: { tenantId, branchId, ...this.dispatchable() },
      include: {
        originStation: { select: { code: true } },
        destinationStation: { select: { code: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    return rows.map((b) => ({
      id: b.id,
      number: b.number,
      biltyDate: isoDate(b.biltyDate),
      originCode: b.originStation?.code ?? null,
      destination: b.destinationCity,
      destinationCode: b.destinationStation?.code ?? null,
      consigneeName: b.consigneeName,
      packages: b.packages,
      chargeableWeightGrams: b.chargeableWeightGrams,
    }));
  }

  private dispatchable(): Prisma.BiltyWhereInput {
    return { mode: 'RAIL', status: 'LR_GENERATED', loadId: null, hubDispatchId: null };
  }

  /* ---------- Dispatches: changes ---------- */

  async createDispatch(user: CurrentUserContext, input: DispatchInput): Promise<DispatchDto> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const profile = await this.settings.ensureDefaults(user.tenantId, tx);
          const branch = await tx.branch.findFirst({
            where: { id: input.branchId, tenantId: user.tenantId },
          });
          if (!branch) throw new NotFoundException('Branch not found');
          assertBranchAllowed(user, branch.id);
          const hub = await tx.hub.findFirst({
            where: { id: input.hubId, tenantId: user.tenantId },
          });
          if (!hub?.isActive) throw new NotFoundException('Hub not found');
          this.assertHubAgent(hub, input.agentId);

          const fy = financialYear(input.sentOn);
          const seq = await tx.hubDispatchSequence.upsert({
            where: { tenantId_branchId_fy: { tenantId: user.tenantId, branchId: branch.id, fy } },
            create: { tenantId: user.tenantId, branchId: branch.id, fy, lastSeq: 1 },
            update: { lastSeq: { increment: 1 } },
          });
          const number = `${profile.tenantCode}/${branch.code}/DSP/${fy}/${String(seq.lastSeq).padStart(4, '0')}`;
          const dispatch = await tx.hubDispatch.create({
            data: {
              tenantId: user.tenantId,
              branchId: branch.id,
              fy,
              seq: seq.lastSeq,
              number,
              hubId: hub.id,
              createdById: user.userId,
              ...this.detailData(input),
            },
          });
          const actor = await this.events.actorFor(user, 'OFFICE', tx);
          await this.attach(tx, actor, dispatch, hub.name, input.biltyIds);
          await this.recordDispatch(tx, actor, dispatch.id, 'hub_dispatch.created', {
            number,
            hub: hub.name,
            ...this.detailData(input),
            bilties: input.biltyIds.length,
          });
          return this.toDto(await this.findDispatch(tx, user.tenantId, dispatch.id));
        });
      } catch (error) {
        const race =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          String(error.meta?.target ?? error.message).includes('HubDispatchSequence');
        if (!race || attempt >= 2) throw error;
      }
    }
  }

  async updateDispatch(
    user: CurrentUserContext,
    id: string,
    input: DispatchUpdate,
  ): Promise<DispatchDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.findDispatch(tx, user.tenantId, id, user.branchIds);
      if (before.status === 'CANCELLED')
        throw new BadRequestException('This dispatch is cancelled');
      this.assertHubAgent(before.hub, input.agentId);
      await tx.hubDispatch.update({ where: { id }, data: this.detailData(input) });
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      await this.recordDispatch(tx, actor, id, 'hub_dispatch.updated', {
        number: before.number,
        ...this.detailData(input),
      });
      return this.toDto(await this.findDispatch(tx, user.tenantId, id));
    });
  }

  async addBilties(user: CurrentUserContext, id: string, biltyIds: string[]): Promise<DispatchDto> {
    return this.prisma.$transaction(async (tx) => {
      const dispatch = await this.findDispatch(tx, user.tenantId, id, user.branchIds);
      if (dispatch.status === 'CANCELLED' || dispatch.status === 'CLOSED') {
        throw new BadRequestException('Bilties can only be added to a dispatch that is still open');
      }
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      await this.attach(tx, actor, dispatch, dispatch.hub.name, biltyIds);
      await this.refreshStatus(tx, id);
      return this.toDto(await this.findDispatch(tx, user.tenantId, id));
    });
  }

  /** Takes a bilty off the dispatch; it is back with the branch. */
  async removeBilty(user: CurrentUserContext, id: string, biltyId: string): Promise<DispatchDto> {
    return this.prisma.$transaction(async (tx) => {
      const dispatch = await this.findDispatch(tx, user.tenantId, id, user.branchIds);
      const item = dispatch.items.find((i) => i.biltyId === biltyId);
      if (!item) throw new NotFoundException('That bilty is not on this dispatch');
      if (isLoaded(item.bilty.load)) {
        throw new BadRequestException(
          `${item.bilty.number} is on ${item.bilty.load?.number}; take it off the load first`,
        );
      }
      await tx.hubDispatchItem.delete({ where: { id: item.id } });
      await tx.bilty.update({ where: { id: biltyId }, data: { hubDispatchId: null } });
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      await this.events.recordStep(tx, actor, item.bilty, `Taken off ${dispatch.number}`);
      await this.refreshStatus(tx, id);
      await this.recordDispatch(tx, actor, id, 'hub_dispatch.bilty_removed', {
        number: dispatch.number,
        bilty: item.bilty.number,
      });
      return this.toDto(await this.findDispatch(tx, user.tenantId, id));
    });
  }

  /** The hub has the parcels: confirmed by the loading agent or the office, bilty by bilty. */
  async receive(
    user: CurrentUserContext,
    id: string,
    biltyIds: string[] | undefined,
    note: string | undefined,
    source: 'OFFICE' | 'AGENT',
  ): Promise<DispatchDto> {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, source, tx);
      const dispatch =
        source === 'AGENT'
          ? await this.findForAgent(tx, actor, id)
          : await this.findDispatch(tx, user.tenantId, id, user.branchIds);
      if (dispatch.status === 'CANCELLED')
        throw new BadRequestException('This dispatch is cancelled');
      const items = dispatch.items.filter(
        (i) => !i.receivedAt && (!biltyIds || biltyIds.includes(i.biltyId)),
      );
      if (!items.length) throw new BadRequestException('There is nothing on the way to receive');
      const now = new Date();
      for (const item of items) {
        await tx.hubDispatchItem.update({
          where: { id: item.id },
          data: { receivedAt: now, receivedByName: actor.name },
        });
        await this.events.recordStep(
          tx,
          actor,
          item.bilty,
          `Received at ${dispatch.hub.name} hub`,
          note,
        );
      }
      await this.refreshStatus(tx, id);
      await this.recordDispatch(tx, actor, id, 'hub_dispatch.received', {
        number: dispatch.number,
        bilties: items.map((i) => i.bilty.number),
        source,
        note,
      });
      return this.toDto(await this.findDispatch(tx, user.tenantId, id));
    });
  }

  /** Only before anything has reached the hub. Its bilties go back to the branch. */
  async cancel(user: CurrentUserContext, id: string): Promise<DispatchDto> {
    return this.prisma.$transaction(async (tx) => {
      const dispatch = await this.findDispatch(tx, user.tenantId, id, user.branchIds);
      if (dispatch.status !== 'SENT' || dispatch.items.some((i) => i.receivedAt)) {
        throw new BadRequestException(
          'Only a dispatch that has not reached the hub can be cancelled; take bilties off it instead',
        );
      }
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      for (const item of dispatch.items) {
        await tx.bilty.update({ where: { id: item.biltyId }, data: { hubDispatchId: null } });
        await this.events.recordStep(tx, actor, item.bilty, `${dispatch.number} cancelled`);
      }
      await tx.hubDispatch.update({
        where: { id },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      await this.recordDispatch(tx, actor, id, 'hub_dispatch.cancelled', {
        number: dispatch.number,
      });
      return this.toDto(await this.findDispatch(tx, user.tenantId, id));
    });
  }

  /** Works out a dispatch's status again after its bilties were received, loaded or unloaded. */
  async refreshStatus(tx: Db, dispatchId: string) {
    const dispatch = await tx.hubDispatch.findUnique({
      where: { id: dispatchId },
      include: {
        items: { include: { bilty: { select: { load: { select: { status: true } } } } } },
      },
    });
    if (!dispatch || dispatch.status === 'CANCELLED') return;
    const status = dispatchStatusFor(
      dispatch.items.map((i) => ({ received: !!i.receivedAt, loaded: isLoaded(i.bilty.load) })),
    );
    if (status !== dispatch.status) {
      await tx.hubDispatch.update({
        where: { id: dispatchId },
        data: { status, closedAt: status === 'CLOSED' ? new Date() : null },
      });
    }
  }

  /** Refreshes the dispatches these bilties came through. */
  async refreshForBilties(tx: Db, biltyIds: string[]) {
    const rows = await tx.bilty.findMany({
      where: { id: { in: biltyIds }, hubDispatchId: { not: null } },
      select: { hubDispatchId: true },
    });
    for (const id of new Set(rows.map((r) => r.hubDispatchId as string)))
      await this.refreshStatus(tx, id);
  }

  /* ---------- Agent area ---------- */

  /** Hubs this agent loads for. */
  async agentHubs(user: CurrentUserContext): Promise<HubDto[]> {
    const actor = await this.events.actorFor(user, 'AGENT');
    if (!actor.agentId) return [];
    return this.listHubs(user.tenantId, { isActive: true, agentIds: { has: actor.agentId } });
  }

  async agentDispatches(user: CurrentUserContext): Promise<DispatchListItem[]> {
    const actor = await this.events.actorFor(user, 'AGENT');
    if (!actor.agentId) return [];
    const since = new Date(Date.now() - 14 * 24 * 3_600_000);
    return this.toListItems(
      await this.prisma.hubDispatch.findMany({
        where: {
          tenantId: user.tenantId,
          hub: { agentIds: { has: actor.agentId } },
          OR: [
            { status: { in: ['SENT', 'RECEIVED'] } },
            { status: 'CLOSED', closedAt: { gte: since } },
          ],
        },
        include: dispatchInclude,
        orderBy: { sentOn: 'asc' },
        take: 100,
      }),
    );
  }

  async getForAgent(user: CurrentUserContext, id: string): Promise<DispatchDto> {
    const actor = await this.events.actorFor(user, 'AGENT');
    return this.toDto(await this.findForAgent(this.prisma, actor, id));
  }

  /* ---------- Helpers ---------- */

  private assertHubAgent(hub: { agentIds: string[] }, agentId: string | null | undefined) {
    if (agentId && !hub.agentIds.includes(agentId)) {
      throw new BadRequestException('Choose one of the hub’s loading agents');
    }
  }

  private detailData(input: DispatchUpdate) {
    return {
      agentId: input.agentId ?? null,
      sentOn: new Date(input.sentOn),
      vehicleNumber: input.vehicleNumber ?? null,
      transporter: input.transporter ?? null,
      driverMobile: input.driverMobile ?? null,
      notes: input.notes ?? null,
    };
  }

  /** Puts bilties on a dispatch, checking each can go. */
  private async attach(
    tx: Db,
    actor: Actor,
    dispatch: {
      id: string;
      number: string;
      branchId: string;
      tenantId: string;
      vehicleNumber: string | null;
    },
    hubName: string,
    biltyIds: string[],
  ) {
    const ids = [...new Set(biltyIds)];
    const bilties = await tx.bilty.findMany({
      where: { tenantId: dispatch.tenantId, id: { in: ids } },
      select: { ...biltyForStatus, branchId: true, mode: true, loadId: true, hubDispatchId: true },
    });
    if (bilties.length !== ids.length) throw new NotFoundException('Bilty not found');
    for (const b of bilties) {
      if (b.branchId !== dispatch.branchId)
        throw new BadRequestException(`${b.number} is from another branch`);
      if (b.mode !== 'RAIL') throw new BadRequestException(`${b.number} is not a rail bilty`);
      if (b.loadId) throw new BadRequestException(`${b.number} is already on a load`);
      if (b.hubDispatchId)
        throw new BadRequestException(`${b.number} is already on a hub dispatch`);
      if (b.status !== 'LR_GENERATED') {
        throw new BadRequestException(`${b.number} can't be sent: it is not waiting for a load`);
      }
    }
    await tx.hubDispatchItem.createMany({
      data: ids.map((biltyId) => ({ dispatchId: dispatch.id, biltyId })),
    });
    await tx.bilty.updateMany({ where: { id: { in: ids } }, data: { hubDispatchId: dispatch.id } });
    const note = dispatch.vehicleNumber
      ? `${dispatch.number}, vehicle ${dispatch.vehicleNumber}`
      : dispatch.number;
    for (const b of bilties)
      await this.events.recordStep(tx, actor, b, `Sent to ${hubName} hub`, note);
  }

  private async findDispatch(
    db: Db,
    tenantId: string,
    id: string,
    branchIds: readonly string[] = [],
  ): Promise<DispatchRow> {
    const dispatch = await db.hubDispatch.findFirst({
      where: { id, tenantId, ...branchScope(branchIds) },
      include: dispatchInclude,
    });
    if (!dispatch) throw new NotFoundException('Dispatch not found');
    return dispatch;
  }

  /** A loading agent sees dispatches to the hubs they load for. */
  private async findForAgent(db: Db, actor: Actor, id: string): Promise<DispatchRow> {
    if (!actor.agentId) throw new ForbiddenException('Your login is not linked to an agent');
    const dispatch = await this.findDispatch(db, actor.tenantId, id);
    if (!dispatch.hub.agentIds.includes(actor.agentId))
      throw new NotFoundException('Dispatch not found');
    return dispatch;
  }

  private async recordDispatch(tx: Db, actor: Actor, id: string, action: string, data: object) {
    await this.audit.record(
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action,
        entityType: 'HubDispatch',
        entityId: id,
        data: toJson({ source: actor.source, ...data }),
      },
      tx,
    );
  }

  private toListItems(rows: DispatchRow[]): DispatchListItem[] {
    return rows.map((d) => {
      const live = d.items.filter((i) => i.bilty.status !== 'CANCELLED');
      return {
        id: d.id,
        number: d.number,
        status: d.status,
        hubName: d.hub.name,
        agentName: d.agent?.name ?? null,
        sentOn: isoDate(d.sentOn),
        vehicleNumber: d.vehicleNumber,
        bilties: live.length,
        received: live.filter((i) => i.receivedAt).length,
        loaded: live.filter((i) => isLoaded(i.bilty.load)).length,
        packages: live.reduce((s, i) => s + i.bilty.packages, 0),
        chargeableWeightGrams: live.reduce((s, i) => s + i.bilty.chargeableWeightGrams, 0),
      };
    });
  }

  private async toDto(d: DispatchRow): Promise<DispatchDto> {
    const [branch, stations] = await Promise.all([
      this.prisma.branch.findUniqueOrThrow({
        where: { id: d.branchId },
        select: { id: true, code: true },
      }),
      this.prisma.station.findMany({
        where: { id: { in: d.hub.stationIds } },
        select: stationRefSelect,
      }),
    ]);
    const items = d.items.map((i) => ({
      biltyId: i.biltyId,
      number: i.bilty.number,
      status: i.bilty.status,
      originCode: i.bilty.originStation?.code ?? null,
      destination: i.bilty.destinationCity,
      destinationCode: i.bilty.destinationStation?.code ?? null,
      consignorName: i.bilty.consignorName,
      consigneeName: i.bilty.consigneeName,
      packages: i.bilty.packages,
      chargeableWeightGrams: i.bilty.chargeableWeightGrams,
      receivedAt: i.receivedAt?.toISOString() ?? null,
      receivedByName: i.receivedByName,
      load: isLoaded(i.bilty.load)
        ? {
            id: i.bilty.load?.id as string,
            number: i.bilty.load?.number as string,
            trainNumber: i.bilty.load?.trainNumber ?? null,
          }
        : null,
    }));
    return {
      id: d.id,
      number: d.number,
      status: d.status,
      branch,
      hub: { id: d.hub.id, name: d.hub.name, stations: stations.map(toStationRef) },
      agent: d.agent,
      sentOn: isoDate(d.sentOn),
      vehicleNumber: d.vehicleNumber,
      transporter: d.transporter,
      driverMobile: d.driverMobile,
      notes: d.notes,
      createdAt: d.createdAt.toISOString(),
      closedAt: d.closedAt?.toISOString() ?? null,
      cancelledAt: d.cancelledAt?.toISOString() ?? null,
      items,
      totals: {
        bilties: items.length,
        packages: items.reduce((s, i) => s + i.packages, 0),
        chargeableWeightGrams: items.reduce((s, i) => s + i.chargeableWeightGrams, 0),
        received: items.filter((i) => i.receivedAt).length,
        loaded: items.filter((i) => i.load).length,
      },
    };
  }
}
