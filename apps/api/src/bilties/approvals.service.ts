import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type ApprovalDecision,
  type ApprovalDto,
  type ApprovalKind,
  type ApprovalStatus,
  type BelowFloorDetails,
  can,
  formatInr,
  type ShipmentStatus,
} from '@railivo/shared';
import { branchScope } from '../access/access.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ShipmentEventsService } from '../shipments/shipment-events.service';

type HeldBilty = {
  id: string;
  number: string;
  status: ShipmentStatus;
  heldFrom: ShipmentStatus | null;
};

/**
 * Approvals (decision 0031). A bilty whose fixed freight is below the company's floor is booked
 * but held, and a manager approves (it is released) or rejects (it stays held until the price is
 * put right or it is cancelled). The person who asked never decides.
 */
@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: ShipmentEventsService,
  ) {}

  /**
   * After a bilty is saved: hold it and ask, update a waiting request, or, when the price is no
   * longer below the floor, withdraw the request and release the hold. Inside the save's
   * transaction, so a failed save asks nothing.
   */
  async reviewFloor(
    tx: Prisma.TransactionClient,
    user: CurrentUserContext,
    bilty: HeldBilty,
    floor: BelowFloorDetails | null,
  ): Promise<void> {
    const last = await tx.approvalRequest.findFirst({
      where: {
        tenantId: user.tenantId,
        entityType: 'BILTY',
        entityId: bilty.id,
        kind: 'BELOW_FLOOR',
      },
      orderBy: { createdAt: 'desc' },
    });
    const actor = await this.events.actorFor(user, 'OFFICE', tx);
    if (floor) {
      if (last?.status === 'PENDING') {
        await tx.approvalRequest.update({
          where: { id: last.id },
          data: { details: toJson(floor) },
        });
        return;
      }
      if (bilty.status !== 'ON_HOLD') {
        await this.events.transition(
          tx,
          actor,
          bilty,
          'ON_HOLD',
          `Waiting for approval: freight ${formatInr(floor.freightPaise)} is ${floor.discountPercent}% below the rate master`,
          { heldFrom: bilty.status },
        );
      }
      const request = await tx.approvalRequest.create({
        data: {
          tenantId: user.tenantId,
          kind: 'BELOW_FLOOR',
          entityType: 'BILTY',
          entityId: bilty.id,
          entityLabel: bilty.number,
          details: toJson(floor),
          requestedById: user.userId,
          requestedByName: actor.name,
        },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'approval.requested',
          entityType: 'ApprovalRequest',
          entityId: request.id,
          data: toJson({ kind: 'BELOW_FLOOR', bilty: bilty.number, ...floor }),
        },
        tx,
      );
      return;
    }
    // Priced back above the floor: nothing to approve any more.
    if (!last || (last.status !== 'PENDING' && last.status !== 'REJECTED')) return;
    if (last.status === 'PENDING') {
      await tx.approvalRequest.update({
        where: { id: last.id },
        data: { status: 'WITHDRAWN', decidedAt: new Date(), decidedByName: 'Price changed' },
      });
    }
    if (bilty.status === 'ON_HOLD' && bilty.heldFrom) {
      await this.events.transition(
        tx,
        actor,
        bilty,
        bilty.heldFrom,
        'Price no longer below the floor',
        {
          heldFrom: null,
        },
      );
    }
  }

  async list(
    user: CurrentUserContext,
    filter: { status?: ApprovalStatus; entityId?: string },
  ): Promise<ApprovalDto[]> {
    const rows = await this.prisma.approvalRequest.findMany({
      where: {
        tenantId: user.tenantId,
        ...(filter.status ? { status: filter.status } : {}),
        ...(filter.entityId ? { entityId: filter.entityId } : {}),
      },
      orderBy: { createdAt: filter.status === 'PENDING' ? 'asc' : 'desc' },
      take: 200,
    });
    // Branch-limited people see requests about their branches' bilties only.
    const visible = user.branchIds.length
      ? new Set(
          (
            await this.prisma.bilty.findMany({
              where: {
                tenantId: user.tenantId,
                id: { in: rows.map((r) => r.entityId) },
                ...branchScope(user.branchIds),
              },
              select: { id: true },
            })
          ).map((b) => b.id),
        )
      : null;
    const mayDecide = can(user.permissions, 'bilties', 'FULL');
    return rows
      .filter((r) => !visible || visible.has(r.entityId))
      .map((r) => ({
        id: r.id,
        kind: r.kind as ApprovalKind,
        entity: {
          type: 'BILTY' as const,
          id: r.entityId,
          label: r.entityLabel,
          href: `/admin/bilties/${r.entityId}`,
        },
        details: r.details as unknown as BelowFloorDetails,
        status: r.status as ApprovalStatus,
        requestedByName: r.requestedByName,
        createdAt: r.createdAt.toISOString(),
        decidedByName: r.decidedByName,
        decidedAt: r.decidedAt?.toISOString() ?? null,
        decisionNote: r.decisionNote,
        canDecide: r.status === 'PENDING' && mayDecide && r.requestedById !== user.userId,
      }));
  }

  /** Approve (the bilty is released) or reject with a reason (it stays held). */
  async decide(user: CurrentUserContext, id: string, decision: ApprovalDecision): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const request = await tx.approvalRequest.findFirst({
        where: { id, tenantId: user.tenantId },
      });
      if (!request) throw new NotFoundException('Request not found');
      if (request.status !== 'PENDING') {
        throw new BadRequestException('This request has already been decided');
      }
      if (request.requestedById === user.userId) {
        throw new ForbiddenException('Someone else must decide a request you made');
      }
      const bilty = await tx.bilty.findFirst({
        where: { id: request.entityId, tenantId: user.tenantId, ...branchScope(user.branchIds) },
        select: { id: true, number: true, status: true, heldFrom: true },
      });
      if (!bilty) throw new NotFoundException('Bilty not found');
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      // Only one decision, even if two managers click at once.
      const { count } = await tx.approvalRequest.updateMany({
        where: { id, status: 'PENDING' },
        data: {
          status: decision.approve ? 'APPROVED' : 'REJECTED',
          decidedById: user.userId,
          decidedByName: actor.name,
          decidedAt: new Date(),
          decisionNote: decision.note ?? null,
        },
      });
      if (count !== 1) throw new BadRequestException('This request has already been decided');
      if (decision.approve && bilty.status === 'ON_HOLD' && bilty.heldFrom) {
        await this.events.transition(
          tx,
          actor,
          bilty,
          bilty.heldFrom,
          `Price approved${decision.note ? `: ${decision.note}` : ''}`,
          { heldFrom: null },
        );
      }
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: decision.approve ? 'approval.approved' : 'approval.rejected',
          entityType: 'ApprovalRequest',
          entityId: id,
          data: toJson({ bilty: bilty.number, note: decision.note ?? null }),
        },
        tx,
      );
    });
  }
}
