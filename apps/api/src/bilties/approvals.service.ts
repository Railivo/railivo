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
  type OverCreditDetails,
  overCreditLimit,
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
    await this.review(tx, user, bilty.id, 'BELOW_FLOOR', floor, {
      hold: (f) =>
        `Waiting for approval: freight ${formatInr(f.freightPaise)} is ${f.discountPercent}% below the rate master`,
      release: 'Price no longer below the floor',
    });
  }

  /**
   * A TBB bilty that takes its customer over their credit limit is held for a manager, like a
   * price below the floor (decision 0059). A yes covers the bilty up to the amount approved, so
   * editing it again asks only if it grows.
   */
  async reviewCredit(
    tx: Prisma.TransactionClient,
    user: CurrentUserContext,
    biltyId: string,
  ): Promise<void> {
    const b = await tx.bilty.findUniqueOrThrow({
      where: { id: biltyId },
      select: {
        paymentType: true,
        billTo: true,
        consignorPartyId: true,
        consigneePartyId: true,
        balancePaise: true,
        collectedPaise: true,
      },
    });
    const partyId = b.billTo === 'CONSIGNOR' ? b.consignorPartyId : b.consigneePartyId;
    const party =
      b.paymentType === 'TBB' && partyId
        ? await tx.party.findFirst({
            where: { id: partyId, tenantId: user.tenantId },
            select: { id: true, name: true, creditLimitPaise: true },
          })
        : null;
    let over: OverCreditDetails | null = null;
    if (party && party.creditLimitPaise !== null) {
      const others = await tx.bilty.aggregate({
        where: {
          tenantId: user.tenantId,
          id: { not: biltyId },
          paymentType: 'TBB',
          status: { not: 'CANCELLED' },
          OR: [
            { billTo: 'CONSIGNOR', consignorPartyId: party.id },
            { billTo: 'CONSIGNEE', consigneePartyId: party.id },
          ],
        },
        _sum: { balancePaise: true, collectedPaise: true },
      });
      over = overCreditLimit({
        partyName: party.name,
        limitPaise: party.creditLimitPaise,
        owedPaise: Math.max(0, (others._sum.balancePaise ?? 0) - (others._sum.collectedPaise ?? 0)),
        biltyPaise: Math.max(0, b.balancePaise - b.collectedPaise),
      });
    }
    await this.review(tx, user, biltyId, 'OVER_CREDIT_LIMIT', over, {
      hold: (d) =>
        `Waiting for approval: ${d.partyName} would owe ${formatInr(d.owedPaise + d.biltyPaise)}, over their credit limit of ${formatInr(d.limitPaise)}`,
      release: 'Within the credit limit now',
      covered: (approved, now) => now.biltyPaise <= approved.biltyPaise,
    });
  }

  /**
   * Holds and asks, updates a waiting request, or withdraws it and releases the hold when it is no
   * longer needed. A bilty is released only when nothing else about it is still waiting.
   */
  private async review<T extends BelowFloorDetails | OverCreditDetails>(
    tx: Prisma.TransactionClient,
    user: CurrentUserContext,
    biltyId: string,
    kind: ApprovalKind,
    details: T | null,
    text: { hold: (d: T) => string; release: string; covered?: (approved: T, now: T) => boolean },
  ): Promise<void> {
    // Read again: another review in the same save may have just held it.
    const bilty = await tx.bilty.findUniqueOrThrow({
      where: { id: biltyId },
      select: { id: true, number: true, status: true, heldFrom: true },
    });
    const last = await tx.approvalRequest.findFirst({
      where: { tenantId: user.tenantId, entityType: 'BILTY', entityId: bilty.id, kind },
      orderBy: { createdAt: 'desc' },
    });
    const actor = await this.events.actorFor(user, 'OFFICE', tx);
    if (details) {
      if (last?.status === 'PENDING') {
        await tx.approvalRequest.update({
          where: { id: last.id },
          data: { details: toJson(details) },
        });
        return;
      }
      if (last?.status === 'APPROVED' && text.covered?.(last.details as unknown as T, details)) {
        return;
      }
      if (bilty.status !== 'ON_HOLD') {
        await this.events.transition(tx, actor, bilty, 'ON_HOLD', text.hold(details), {
          heldFrom: bilty.status,
        });
      }
      const request = await tx.approvalRequest.create({
        data: {
          tenantId: user.tenantId,
          kind,
          entityType: 'BILTY',
          entityId: bilty.id,
          entityLabel: bilty.number,
          details: toJson(details),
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
          data: toJson({ kind, bilty: bilty.number, ...details }),
        },
        tx,
      );
      return;
    }
    // Nothing to approve any more.
    if (!last || (last.status !== 'PENDING' && last.status !== 'REJECTED')) return;
    if (last.status === 'PENDING') {
      await tx.approvalRequest.update({
        where: { id: last.id },
        data: { status: 'WITHDRAWN', decidedAt: new Date(), decidedByName: text.release },
      });
    }
    if (
      bilty.status === 'ON_HOLD' &&
      bilty.heldFrom &&
      !(await this.stillWaiting(tx, bilty.id, kind))
    ) {
      await this.events.transition(tx, actor, bilty, bilty.heldFrom, text.release, {
        heldFrom: null,
      });
    }
  }

  /** Whether a request of another kind about the bilty is still waiting, or was turned down. */
  private async stillWaiting(tx: Prisma.TransactionClient, biltyId: string, except: string) {
    const rows = await tx.approvalRequest.findMany({
      where: { entityType: 'BILTY', entityId: biltyId, kind: { not: except } },
      orderBy: { createdAt: 'desc' },
      select: { kind: true, status: true },
    });
    const latest = new Map<string, string>();
    for (const r of rows) if (!latest.has(r.kind)) latest.set(r.kind, r.status);
    return [...latest.values()].some((st) => st === 'PENDING' || st === 'REJECTED');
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
        kind: r.kind,
        details: r.details,
        entity: {
          type: 'BILTY' as const,
          id: r.entityId,
          label: r.entityLabel,
          href: `/admin/bilties/${r.entityId}`,
        },
        status: r.status as ApprovalStatus,
        requestedByName: r.requestedByName,
        createdAt: r.createdAt.toISOString(),
        decidedByName: r.decidedByName,
        decidedAt: r.decidedAt?.toISOString() ?? null,
        decisionNote: r.decisionNote,
        canDecide: r.status === 'PENDING' && mayDecide && r.requestedById !== user.userId,
      })) as unknown as ApprovalDto[];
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
      if (
        decision.approve &&
        bilty.status === 'ON_HOLD' &&
        bilty.heldFrom &&
        !(await this.stillWaiting(tx, bilty.id, request.kind))
      ) {
        const what = request.kind === 'OVER_CREDIT_LIMIT' ? 'Credit' : 'Price';
        await this.events.transition(
          tx,
          actor,
          bilty,
          bilty.heldFrom,
          `${what} approved${decision.note ? `: ${decision.note}` : ''}`,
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
