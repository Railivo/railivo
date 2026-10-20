import { BadRequestException, Injectable } from '@nestjs/common';
import {
  type BiltyEventDto,
  canTransition,
  SHIPMENT_STATUS_LABELS,
  type ShipmentStatus,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Who made a change, as recorded on each event. */
export interface Actor {
  tenantId: string;
  userId: string | null;
  name: string | null;
  source: 'OFFICE' | 'AGENT' | 'SYSTEM';
  /** Set for work done in the agent area: which agent did it (for agent payments). */
  agentId: string | null;
}

/**
 * The only place bilty statuses change. Every change is checked against the status rules
 * (packages/shared/src/statuses.ts) and recorded as an event: the tracking timeline and the
 * record of who did the work.
 */
@Injectable()
export class ShipmentEventsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Looks up the caller's name (and agent, in the agent area) once per request. */
  async actorFor(
    user: CurrentUserContext,
    source: 'OFFICE' | 'AGENT',
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Actor> {
    const row = await db.user.findFirst({
      where: { id: user.userId, tenantId: user.tenantId },
      select: { name: true, agentId: true },
    });
    return {
      tenantId: user.tenantId,
      userId: user.userId,
      name: row?.name ?? null,
      source,
      agentId: source === 'AGENT' ? (row?.agentId ?? null) : null,
    };
  }

  /** Records the first event of a new bilty. */
  async recordCreated(
    tx: Prisma.TransactionClient,
    actor: Actor,
    biltyId: string,
    status: ShipmentStatus,
  ) {
    await tx.biltyEvent.create({
      data: this.eventData(actor, biltyId, null, status, 'Bilty issued'),
    });
  }

  /** Moves one bilty to a new status, or refuses with a clear message. */
  async transition(
    tx: Prisma.TransactionClient,
    actor: Actor,
    bilty: { id: string; number: string; status: ShipmentStatus; heldFrom: ShipmentStatus | null },
    to: ShipmentStatus,
    note?: string | null,
    extra: Prisma.BiltyUpdateInput = {},
  ) {
    if (!canTransition(bilty.status, to, bilty.heldFrom ?? undefined)) {
      throw new BadRequestException(
        `${bilty.number} is "${SHIPMENT_STATUS_LABELS[bilty.status]}" and can't be marked "${SHIPMENT_STATUS_LABELS[to]}"`,
      );
    }
    await tx.bilty.update({ where: { id: bilty.id }, data: { ...extra, status: to } });
    await tx.biltyEvent.create({
      data: this.eventData(actor, bilty.id, bilty.status, to, note ?? null),
    });
  }

  /** Records a step that doesn't change the status, e.g. "Sent to Ahmedabad hub". */
  async recordStep(
    tx: Prisma.TransactionClient,
    actor: Actor,
    bilty: { id: string; status: ShipmentStatus },
    label: string,
    note?: string | null,
  ) {
    await tx.biltyEvent.create({
      data: { ...this.eventData(actor, bilty.id, bilty.status, bilty.status, note ?? null), label },
    });
  }

  async list(tenantId: string, biltyId: string): Promise<BiltyEventDto[]> {
    const events = await this.prisma.biltyEvent.findMany({
      where: { tenantId, biltyId },
      orderBy: { createdAt: 'asc' },
    });
    return events.map((e) => ({
      id: e.id,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      note: e.note,
      label: e.label,
      source: e.source,
      actorName: e.actorName,
      createdAt: e.createdAt.toISOString(),
    }));
  }

  private eventData(
    actor: Actor,
    biltyId: string,
    fromStatus: ShipmentStatus | null,
    toStatus: ShipmentStatus,
    note: string | null,
  ): Prisma.BiltyEventUncheckedCreateInput {
    return {
      tenantId: actor.tenantId,
      biltyId,
      fromStatus,
      toStatus,
      note,
      source: actor.source,
      actorUserId: actor.userId,
      actorName: actor.name,
      agentId: actor.agentId,
    };
  }
}
