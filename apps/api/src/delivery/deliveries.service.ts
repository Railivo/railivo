import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AT_DESTINATION_STATUSES,
  agentDuePaise,
  type CollectionDto,
  type CollectionInput,
  can,
  type DeliverInput,
  type DeliveryListItem,
  deliveryProblems,
  indianMobile,
  outstandingPaise,
  type ShipmentStatus,
} from '@railivo/shared';
import { branchScope } from '../access/access.service';
import { PostingsService } from '../accounts/postings.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { CommissionsService } from '../commissions/commissions.service';
import type { Prisma } from '../generated/prisma/client';
import { nextReceiptNumber, refreshInvoiceStatus } from '../invoices/billing';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { type Actor, ShipmentEventsService } from '../shipments/shipment-events.service';
import { WalletsService } from '../wallets/wallets.service';

type Db = Prisma.TransactionClient;
type Source = 'OFFICE' | 'AGENT';

export type DeliveryView = 'waiting' | 'ready' | 'delivered' | 'due';

const listInclude = {
  _count: { select: { photos: { where: { category: 'POD', removedAt: null } } } },
  originStation: { select: { code: true } },
  destinationStation: {
    select: {
      code: true,
      podRequired: true,
      agents: {
        where: { agent: { isActive: true } },
        select: { agent: { select: { name: true } } },
      },
    },
  },
  events: {
    where: { toStatus: 'RECEIVED_AT_DESTINATION' as const },
    orderBy: { createdAt: 'desc' as const },
    take: 1,
    select: { createdAt: true },
  },
} satisfies Prisma.BiltyInclude;

const collectionInclude = {
  bilty: { select: { number: true } },
  agent: { select: { id: true, name: true } },
} satisfies Prisma.CollectionInclude;
type CollectionRow = Prisma.CollectionGetPayload<{ include: typeof collectionInclude }>;

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

export function toCollectionDto(c: CollectionRow): CollectionDto {
  return {
    id: c.id,
    receiptNumber: c.receiptNumber,
    invoiceId: c.invoiceId,
    biltyId: c.biltyId,
    biltyNumber: c.bilty.number,
    amountPaise: c.amountPaise,
    mode: c.mode,
    reference: c.reference,
    collectedBy: c.collectedBy,
    agent: c.agent,
    serviceChargePaise: c.serviceChargePaise,
    tdsPaise: c.tdsPaise,
    agentDuePaise: c.agentDuePaise,
    remittedPaise: c.remittedPaise,
    receivedOn: isoDate(c.receivedOn),
    note: c.note,
    createdByName: c.createdByName,
    createdAt: c.createdAt.toISOString(),
    cancelledAt: c.cancelledAt?.toISOString() ?? null,
    cancelReason: c.cancelReason,
  };
}

/** Delivery at the destination and money received against bilties (docs/PLAN.md 5.6). */
@Injectable()
export class DeliveriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: ShipmentEventsService,
    private readonly postings: PostingsService,
    private readonly notifications: NotificationsService,
    private readonly commissions: CommissionsService,
    private readonly wallets: WalletsService,
  ) {}

  /* ---------- Lists ---------- */

  async list(
    user: CurrentUserContext,
    view: DeliveryView,
    search?: string,
  ): Promise<DeliveryListItem[]> {
    return this.listWhere(
      { tenantId: user.tenantId, ...branchScope(user.branchIds) },
      view,
      search,
    );
  }

  /** Deliveries at the agent's stations. */
  async agentList(user: CurrentUserContext, view: DeliveryView): Promise<DeliveryListItem[]> {
    const actor = await this.events.actorFor(user, 'AGENT');
    const stations = await this.agentStationIds(this.prisma, actor);
    return this.listWhere(
      { tenantId: user.tenantId, destinationStationId: { in: stations } },
      view,
    );
  }

  private async listWhere(base: Prisma.BiltyWhereInput, view: DeliveryView, search?: string) {
    const term = search?.trim();
    const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const byView: Record<DeliveryView, Prisma.BiltyWhereInput> = {
      waiting: { status: 'RECEIVED_AT_DESTINATION' },
      ready: { status: { in: ['READY_FOR_COLLECTION', 'OUT_FOR_DELIVERY'] } },
      delivered: { status: 'DELIVERED', deliveredAt: { gte: monthAgo } },
      // To Pay with money still to collect; compared column-to-column below.
      due: { paymentType: 'TO_PAY', status: { notIn: ['CANCELLED'] }, balancePaise: { gt: 0 } },
    };
    const otpRequired = await this.notifications.deliveryOtpOn(base.tenantId as string);
    const rows = await this.prisma.bilty.findMany({
      where: {
        ...base,
        ...byView[view],
        ...(term
          ? {
              OR: [
                { number: { contains: term, mode: 'insensitive' } },
                { consigneeName: { contains: term, mode: 'insensitive' } },
                { consigneeMobile: { contains: term } },
              ],
            }
          : {}),
      },
      include: listInclude,
      orderBy: view === 'delivered' ? { deliveredAt: 'desc' } : { createdAt: 'asc' },
      take: 500,
    });
    return rows
      .filter((b) => view !== 'due' || b.collectedPaise < b.balancePaise)
      .map((b) => ({
        id: b.id,
        number: b.number,
        status: b.status,
        biltyDate: isoDate(b.biltyDate),
        originCode: b.originStation?.code ?? null,
        destinationCode: b.destinationStation?.code ?? null,
        destinationCity: b.destinationCity,
        consigneeName: b.consigneeName,
        consigneeMobile: b.consigneeMobile,
        packages: b.packages,
        deliveryType: b.deliveryType,
        paymentType: b.paymentType,
        balancePaise: b.balancePaise,
        collectedPaise: b.collectedPaise,
        outstandingPaise: outstandingPaise(b),
        receivedAt: b.events[0]?.createdAt.toISOString() ?? null,
        deliveredAt: b.deliveredAt?.toISOString() ?? null,
        agentName: b.destinationStation?.agents.map((a) => a.agent.name).join(', ') || null,
        podRequired: b.destinationStation?.podRequired ?? false,
        podPhotos: b._count.photos,
        otpRequired,
        otpSentAt: b.deliveryOtpSentAt?.toISOString() ?? null,
      }));
  }

  /* ---------- Delivery ---------- */

  /**
   * Ready for collection at the station, out with a delivery person, or back to the agent
   * after a failed attempt.
   */
  async step(
    user: CurrentUserContext,
    id: string,
    to: 'READY_FOR_COLLECTION' | 'OUT_FOR_DELIVERY' | 'RECEIVED_AT_DESTINATION',
    note: string | undefined,
    source: Source,
    confirmed: string[] = [],
  ) {
    await this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, source, tx);
      actor.confirmed = confirmed;
      const bilty = await this.findForAction(tx, user, actor, id);
      if (to === 'RECEIVED_AT_DESTINATION' && bilty.status !== 'OUT_FOR_DELIVERY') {
        throw new BadRequestException('Only a bilty out for delivery can come back to the agent');
      }
      await this.events.transition(
        tx,
        actor,
        bilty,
        to,
        note ?? (to === 'RECEIVED_AT_DESTINATION' ? 'Delivery attempt failed' : null),
      );
    });
  }

  async deliver(user: CurrentUserContext, id: string, input: DeliverInput, source: Source) {
    const otpRequired = await this.notifications.deliveryOtpOn(user.tenantId);
    const canSkipOtp = source === 'OFFICE' && can(user.permissions, 'deliveries', 'FULL');
    if (otpRequired && !input.withoutOtp && input.otp) {
      const wrong = await this.notifications.checkDeliveryCode(user.tenantId, id, input.otp);
      if (wrong) {
        throw new BadRequestException({
          message: 'Validation failed',
          issues: [{ path: 'otp', message: wrong }],
        });
      }
    }
    await this.prisma.$transaction(
      async (tx) => {
        const actor = await this.events.actorFor(user, source, tx);
        actor.confirmed = input.confirmed;
        const bilty = await this.findForAction(tx, user, actor, id);
        const station = bilty.destinationStationId
          ? await tx.station.findUnique({ where: { id: bilty.destinationStationId } })
          : null;
        const problems = deliveryProblems({
          status: bilty.status,
          paymentType: bilty.paymentType,
          balancePaise: bilty.balancePaise,
          collectedPaise: bilty.collectedPaise,
          podRequired: station?.podRequired ?? false,
          podPhotos: await tx.photo.count({
            where: { biltyId: bilty.id, category: 'POD', removedAt: null },
          }),
          input,
          canOverride: source === 'OFFICE' && can(user.permissions, 'deliveries', 'FULL'),
          otpRequired,
          canSkipOtp,
        });
        if (problems.length) throw new BadRequestException(problems[0]?.message);

        if (input.collection) {
          await this.createCollection(tx, user, actor, bilty, input.collection);
        }
        let current: { status: ShipmentStatus } = bilty;
        // A bilty still with the agent goes through ready/out first, as the status rules require.
        if (current.status === 'RECEIVED_AT_DESTINATION') {
          const next = bilty.deliveryType === 'DOOR' ? 'OUT_FOR_DELIVERY' : 'READY_FOR_COLLECTION';
          // On the way to delivered: no "ready" message, and no new code.
          await this.events.transition(tx, { ...actor, quiet: true }, bilty, next);
          current = { status: next };
        }
        const outstanding = outstandingPaise(
          await tx.bilty.findUniqueOrThrow({
            where: { id },
            select: { balancePaise: true, collectedPaise: true },
          }),
        );
        await this.events.transition(
          tx,
          actor,
          { ...bilty, status: current.status },
          'DELIVERED',
          input.note ?? (input.receiverName ? `Delivered to ${input.receiverName}` : null),
          {
            deliveredAt: new Date(),
            receiverName: input.receiverName ?? null,
            receiverMobile: input.receiverMobile ?? null,
            deliveryNote: input.note ?? null,
            deliveredWithBalanceDue: bilty.paymentType === 'TO_PAY' && outstanding > 0,
            // The code has done its job.
            deliveryOtpHash: null,
          },
        );
        // What agents and staff earn on it, by the company's rules (decision 0061).
        await this.commissions.earn(tx, user.tenantId, id);
        if (otpRequired && input.withoutOtp) {
          // Only ops or an admin get here (deliveryProblems), always with a note.
          await this.audit.record(
            {
              tenantId: user.tenantId,
              actorUserId: user.userId,
              action: 'bilty.delivered_without_code',
              entityType: 'Bilty',
              entityId: id,
              data: toJson({ number: bilty.number, note: input.note ?? null }),
            },
            tx,
          );
        }
        await this.audit.record(
          {
            tenantId: user.tenantId,
            actorUserId: user.userId,
            action: 'bilty.delivered',
            entityType: 'Bilty',
            entityId: id,
            data: toJson({
              number: bilty.number,
              source,
              receiverName: input.receiverName ?? null,
              balanceDuePaise: outstanding,
              note: input.note ?? null,
            }),
          },
          tx,
        );
      },
      { timeout: 20_000 },
    );
  }

  /**
   * Sends the consignee a new delivery code (the old one stops working), e.g. the message was
   * lost. At most three times an hour per bilty.
   */
  async resendCode(user: CurrentUserContext, id: string, source: Source) {
    await this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, source, tx);
      const bilty = await this.findForAction(tx, user, actor, id);
      if (!(await this.notifications.deliveryOtpOn(user.tenantId, tx))) {
        throw new BadRequestException(
          'Delivery codes are switched off in Settings → Notifications',
        );
      }
      if (bilty.status !== 'READY_FOR_COLLECTION' && bilty.status !== 'OUT_FOR_DELIVERY') {
        throw new BadRequestException(
          'Mark it ready for collection or out for delivery first; that sends the code',
        );
      }
      if (!indianMobile(bilty.consigneeMobile)) {
        throw new BadRequestException(
          'The consignee has no valid mobile on this bilty, so a code can’t be sent. Ops or an admin can deliver without it.',
        );
      }
      const recent = await tx.notificationMessage.count({
        where: {
          biltyId: id,
          event: { in: ['READY_FOR_COLLECTION', 'OUT_FOR_DELIVERY'] },
          recipient: 'CONSIGNEE',
          createdAt: { gte: new Date(Date.now() - 60 * 60_000) },
        },
      });
      if (recent >= 3) {
        throw new BadRequestException(
          'A code was sent three times in the last hour. Try again later.',
        );
      }
      await this.notifications.queue(tx, user.tenantId, id, bilty.status, { codeOnly: true });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'bilty.delivery_code_sent',
          entityType: 'Bilty',
          entityId: id,
          data: toJson({ number: bilty.number, source }),
        },
        tx,
      );
    });
  }

  /* ---------- Collections ---------- */

  async listCollections(user: CurrentUserContext, biltyId: string): Promise<CollectionDto[]> {
    const bilty = await this.prisma.bilty.findFirst({
      where: { id: biltyId, tenantId: user.tenantId, ...branchScope(user.branchIds) },
      select: { id: true },
    });
    if (!bilty) throw new NotFoundException('Bilty not found');
    const rows = await this.prisma.collection.findMany({
      where: { biltyId },
      include: collectionInclude,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toCollectionDto);
  }

  async addCollection(
    user: CurrentUserContext,
    biltyId: string,
    input: CollectionInput,
    source: Source,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const actor = await this.events.actorFor(user, source, tx);
      const bilty = await this.findForAction(tx, user, actor, biltyId, { anyStatus: true });
      if (bilty.status === 'CANCELLED') throw new BadRequestException('This bilty is cancelled');
      const row = await this.createCollection(tx, user, actor, bilty, input);
      return toCollectionDto(row);
    });
  }

  async cancelCollection(user: CurrentUserContext, id: string, reason: string) {
    await this.prisma.$transaction(async (tx) => {
      const c = await tx.collection.findFirst({
        where: { id, tenantId: user.tenantId, ...branchScope(user.branchIds) },
        include: collectionInclude,
      });
      if (!c) throw new NotFoundException('Payment not found');
      if (c.cancelledAt) throw new BadRequestException('This payment is already cancelled');
      if (c.remittedPaise > 0) {
        throw new BadRequestException(
          'The agent has already sent money for this payment; cancel that remittance first',
        );
      }
      await tx.collection.update({
        where: { id },
        data: { cancelledAt: new Date(), cancelReason: reason },
      });
      await this.postings.sync(
        tx,
        { tenantId: user.tenantId, userId: user.userId },
        'COLLECTION',
        id,
      );
      await tx.bilty.update({
        where: { id: c.biltyId },
        data: { collectedPaise: { decrement: c.amountPaise + c.tdsPaise } },
      });
      const billed = await tx.bilty.findUnique({
        where: { id: c.biltyId },
        select: { invoiceId: true },
      });
      await refreshInvoiceStatus(tx, billed?.invoiceId);
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'collection.cancelled',
          entityType: 'Collection',
          entityId: id,
          data: toJson({ bilty: c.bilty.number, amountPaise: c.amountPaise, reason }),
        },
        tx,
      );
    });
  }

  private async createCollection(
    tx: Db,
    user: CurrentUserContext,
    actor: Actor,
    bilty: {
      id: string;
      number: string;
      branchId: string;
      balancePaise: number;
      collectedPaise: number;
      destinationStationId: string | null;
    },
    input: CollectionInput & { agentId?: string | null },
  ) {
    const due = outstandingPaise(bilty);
    // TDS the customer deducted settles the bilty along with the money (docs/PLAN.md 5.11).
    const settles = input.amountPaise + (input.tdsPaise ?? 0);
    if (settles > due) {
      throw new BadRequestException(
        due === 0 ? 'Nothing is due on this bilty' : 'That is more than what is due on this bilty',
      );
    }
    // In the agent area the collection is always the agent's own.
    let agentId: string | null = null;
    if (actor.source === 'AGENT') {
      if (input.collectedBy !== 'AGENT') {
        throw new ForbiddenException('Agents record what they collected themselves');
      }
      agentId = actor.agentId;
      // An agent may hold only so much To Pay cash before sending money in (decision 0069).
      if (agentId) {
        await this.wallets.assertAgentRoom(tx, user.tenantId, agentId, agentDuePaise(input));
      }
    } else if (input.collectedBy === 'AGENT') {
      agentId = input.agentId ?? (await this.onlyAgentAt(tx, bilty.destinationStationId));
      if (!agentId) throw new BadRequestException('Choose the agent who collected the money');
      const agent = await tx.agent.findFirst({ where: { id: agentId, tenantId: user.tenantId } });
      if (!agent) throw new NotFoundException('Agent not found');
    }

    const receiptNumber = await nextReceiptNumber(
      tx,
      user.tenantId,
      bilty.branchId,
      input.receivedOn,
    );
    const row = await tx.collection.create({
      data: {
        tenantId: user.tenantId,
        receiptNumber,
        biltyId: bilty.id,
        branchId: bilty.branchId,
        amountPaise: input.amountPaise,
        mode: input.mode,
        reference: input.reference ?? null,
        collectedBy: input.collectedBy,
        agentId,
        serviceChargePaise: input.serviceChargePaise,
        tdsPaise: input.tdsPaise ?? 0,
        agentDuePaise: agentDuePaise(input),
        receivedOn: new Date(input.receivedOn),
        note: input.note ?? null,
        createdById: user.userId,
        createdByName: actor.name,
      },
      include: collectionInclude,
    });
    await tx.bilty.update({
      where: { id: bilty.id },
      data: { collectedPaise: { increment: settles } },
    });
    await this.postings.sync(
      tx,
      { tenantId: user.tenantId, userId: user.userId },
      'COLLECTION',
      row.id,
    );
    // A bilty on a bill: the bill may now be part paid or paid.
    const billed = await tx.bilty.findUnique({
      where: { id: bilty.id },
      select: { invoiceId: true },
    });
    await refreshInvoiceStatus(tx, billed?.invoiceId);
    await this.audit.record(
      {
        tenantId: user.tenantId,
        actorUserId: user.userId,
        action: 'collection.recorded',
        entityType: 'Collection',
        entityId: row.id,
        data: toJson({
          bilty: bilty.number,
          amountPaise: input.amountPaise,
          mode: input.mode,
          collectedBy: input.collectedBy,
          serviceChargePaise: input.serviceChargePaise,
          tdsPaise: input.tdsPaise,
          source: actor.source,
        }),
      },
      tx,
    );
    return row;
  }

  /** One payment with its bilty, for the printed money receipt. */
  async getCollection(user: CurrentUserContext, id: string): Promise<CollectionDto> {
    const c = await this.prisma.collection.findFirst({
      where: { id, tenantId: user.tenantId, ...branchScope(user.branchIds) },
      include: collectionInclude,
    });
    if (!c) throw new NotFoundException('Payment not found');
    return toCollectionDto(c);
  }

  /** The destination station's agent, when there is exactly one. */
  private async onlyAgentAt(tx: Db, stationId: string | null): Promise<string | null> {
    if (!stationId) return null;
    const rows = await tx.agentStation.findMany({
      where: { stationId, agent: { isActive: true } },
      select: { agentId: true },
    });
    return rows.length === 1 ? (rows[0]?.agentId ?? null) : null;
  }

  /**
   * The bilty, if the caller may work on it: in their branches (office) or arriving at one of
   * their stations (agent), and waiting for delivery unless `anyStatus`.
   */
  private async findForAction(
    tx: Db,
    user: CurrentUserContext,
    actor: Actor,
    id: string,
    { anyStatus = false } = {},
  ) {
    const bilty = await tx.bilty.findFirst({
      where: {
        id,
        tenantId: user.tenantId,
        ...(actor.source === 'OFFICE' ? branchScope(user.branchIds) : {}),
      },
    });
    if (!bilty) throw new NotFoundException('Bilty not found');
    if (actor.source === 'AGENT') {
      const mine = await this.agentStationIds(tx, actor);
      if (!bilty.destinationStationId || !mine.includes(bilty.destinationStationId)) {
        throw new ForbiddenException('This bilty is not coming to one of your stations');
      }
    }
    if (!anyStatus && !AT_DESTINATION_STATUSES.includes(bilty.status)) {
      throw new BadRequestException(`${bilty.number} has not been received at the destination yet`);
    }
    return bilty;
  }

  private async agentStationIds(db: Db, actor: Actor): Promise<string[]> {
    if (!actor.agentId) throw new ForbiddenException('Your login is not linked to an agent');
    const rows = await db.agentStation.findMany({
      where: { agentId: actor.agentId },
      select: { stationId: true },
    });
    return rows.map((r) => r.stationId);
  }
}
