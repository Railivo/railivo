import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type ClaimStatus,
  can,
  EXCEPTION_ACTION_LABELS,
  EXCEPTION_KINDS,
  EXCEPTION_NOTIFICATION_EVENTS,
  EXCEPTION_STATUS,
  type ExceptionAction,
  type ExceptionActionInput,
  type ExceptionKind,
  type ExceptionRowDto,
  type ExceptionsDto,
  exceptionActionsFor,
  exceptionTarget,
} from '@railivo/shared';
import { branchScope } from '../access/access.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { NotesService } from '../invoices/notes.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { ShipmentEventsService } from '../shipments/shipment-events.service';

const biltyForStatus = { id: true, number: true, status: true, heldFrom: true } as const;

/** Bilties that are stuck and need someone to act (decision 0054). */
@Injectable()
export class ExceptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: ShipmentEventsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly notes: NotesService,
  ) {}

  /** What the user may do to this bilty now; Lost needs Bilties: Full. */
  async actionsFor(user: CurrentUserContext, biltyId: string): Promise<ExceptionAction[]> {
    const bilty = await this.prisma.bilty.findFirst({
      where: { id: biltyId, tenantId: user.tenantId, ...branchScope(user.branchIds) },
      select: biltyForStatus,
    });
    if (!bilty) throw new NotFoundException('Bilty not found');
    return exceptionActionsFor(bilty).filter((a) => a !== 'LOST' || this.full(user));
  }

  /**
   * Holds, resumes, returns or marks a bilty damaged or lost (decision 0054): one status change
   * through ShipmentEventsService, with the reason in its history, audited.
   */
  async act(
    user: CurrentUserContext,
    biltyId: string,
    input: ExceptionActionInput,
  ): Promise<{ status: string; debitNote: string | null }> {
    if (input.action === 'LOST' && !this.full(user)) {
      throw new ForbiddenException('Marking a bilty lost needs Bilties: Full access');
    }
    if (
      input.returnChargesPaise &&
      !user.roles.includes('SUPER_ADMIN') &&
      !can(user.permissions, 'deliveries', 'EDIT')
    ) {
      throw new ForbiddenException(
        'Adding return charges makes a debit note, which needs Deliveries: Edit access',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const bilty = await tx.bilty.findFirst({
        where: { id: biltyId, tenantId: user.tenantId, ...branchScope(user.branchIds) },
        select: biltyForStatus,
      });
      if (!bilty) throw new NotFoundException('Bilty not found');
      const to = exceptionTarget(input.action, bilty);
      if (!to) {
        throw new BadRequestException(
          bilty.status === 'MANIFESTED' && input.action === 'HOLD'
            ? `${bilty.number} is on a load. Take it off the load first, then hold it.`
            : `${bilty.number} can't be "${EXCEPTION_ACTION_LABELS[input.action].toLowerCase()}" now`,
        );
      }
      if (input.action === 'RESUME') {
        const waiting = await tx.approvalRequest.count({
          where: {
            tenantId: user.tenantId,
            entityType: 'BILTY',
            entityId: bilty.id,
            status: 'PENDING',
          },
        });
        if (waiting) {
          throw new BadRequestException(
            'Its price is waiting for approval; it resumes when a manager approves it',
          );
        }
      }
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      await this.events.transition(
        tx,
        actor,
        bilty,
        to,
        input.note ?? null,
        input.action === 'HOLD'
          ? { heldFrom: bilty.status }
          : bilty.status === 'ON_HOLD'
            ? { heldFrom: null }
            : {},
      );
      // Bringing it back is charged as a debit note on the bilty, with GST (decision 0066).
      let debitNote: string | null = null;
      if (input.action === 'RETURNED' && input.returnChargesPaise) {
        const note = await this.notes.createIn(tx, user, {
          biltyId: bilty.id,
          kind: 'DEBIT',
          noteDate: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
          taxablePaise: input.returnChargesPaise,
          reason: `Return to origin charges${input.note ? `: ${input.note}` : ''}`.slice(0, 300),
        });
        debitNote = note.number;
      }
      // The customer hears why it is held or coming back (decision 0056), if the company chose so.
      if (input.action === 'HOLD' || input.action === 'RETURN') {
        await this.notifications.queue(
          tx,
          user.tenantId,
          bilty.id,
          EXCEPTION_NOTIFICATION_EVENTS[input.action],
          { reason: input.note },
        );
      }
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: `bilty.${input.action.toLowerCase()}`,
          entityType: 'Bilty',
          entityId: bilty.id,
          data: toJson({
            number: bilty.number,
            from: bilty.status,
            to,
            note: input.note ?? null,
            ...(debitNote ? { debitNote, returnChargesPaise: input.returnChargesPaise } : {}),
          }),
        },
        tx,
      );
      return { status: to, debitNote };
    });
  }

  private full(user: CurrentUserContext) {
    return user.roles.includes('SUPER_ADMIN') || can(user.permissions, 'bilties', 'FULL');
  }

  async list(user: CurrentUserContext, kind: ExceptionKind): Promise<ExceptionsDto> {
    const base = { tenantId: user.tenantId, ...branchScope(user.branchIds) };
    const counts = Object.fromEntries(
      await Promise.all(
        EXCEPTION_KINDS.map(async (k) => [
          k,
          await this.prisma.bilty.count({ where: { ...base, ...this.where(k) } }),
        ]),
      ),
    ) as Record<ExceptionKind, number>;

    const bilties = await this.prisma.bilty.findMany({
      where: { ...base, ...this.where(kind) },
      include: {
        originStation: { select: { code: true } },
        destinationStation: { select: { code: true } },
        events: {
          where: { label: null },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { createdAt: true, note: true, actorName: true },
        },
        claims: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, number: true, status: true },
        },
      },
      take: 300,
    });
    const rows: ExceptionRowDto[] = bilties.map((b) => {
      const last = b.events[0];
      const claim = b.claims[0];
      return {
        id: b.id,
        number: b.number,
        kind,
        since: (last?.createdAt ?? b.updatedAt).toISOString(),
        note: last?.note ?? null,
        by: last?.actorName ?? null,
        route: `${b.originStation?.code ?? b.originCity} → ${b.destinationStation?.code ?? b.destinationCity}`,
        consignorName: b.consignorName,
        consigneeName: b.consigneeName,
        consigneeMobile: b.consigneeMobile,
        packages: b.packages,
        claim: claim
          ? { id: claim.id, number: claim.number, status: claim.status as ClaimStatus }
          : null,
      };
    });
    rows.sort((a, b) => a.since.localeCompare(b.since));
    return { counts, rows };
  }

  /**
   * A failed delivery attempt is a bilty at the destination that was once brought back from Out
   * for delivery (it can only be back there if the attempt failed); the others are their status.
   */
  private where(kind: ExceptionKind): Prisma.BiltyWhereInput {
    if (kind !== 'DELIVERY_FAILED') return { status: EXCEPTION_STATUS[kind] };
    return {
      status: 'RECEIVED_AT_DESTINATION',
      events: { some: { fromStatus: 'OUT_FOR_DELIVERY', toStatus: 'RECEIVED_AT_DESTINATION' } },
    };
  }
}
