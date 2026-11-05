import { BadRequestException, Injectable } from '@nestjs/common';
import {
  type BiltyEventDto,
  canTransition,
  type FormulaScope,
  NOTIFICATION_EVENT_FOR_STATUS,
  SHIPMENT_STATUS_LABELS,
  type ShipmentStatus,
  type WorkflowAppliesTo,
  workflowProblem,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

/** Who made a change, as recorded on each event. */
export interface Actor {
  tenantId: string;
  userId: string | null;
  name: string | null;
  source: 'OFFICE' | 'AGENT' | 'SYSTEM';
  /** Set for work done in the agent area: which agent did it (for agent payments). */
  agentId: string | null;
  /** The person's role, for workflow rules that say who may do a step. */
  roleId?: string | null;
  superAdmin?: boolean;
  /** Workflow checklist ticks sent with the action ("<ruleId>:<item>"). */
  confirmed?: string[];
  /** Steps made on the way to another (e.g. ready, during a delivery) send no messages. */
  quiet?: boolean;
}

/**
 * The only place bilty statuses change. Every change is checked against the status rules
 * (packages/shared/src/statuses.ts) and recorded as an event: the tracking timeline and the
 * record of who did the work.
 */
@Injectable()
export class ShipmentEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Looks up the caller's name (and agent, in the agent area) once per request. */
  async actorFor(
    user: CurrentUserContext,
    source: 'OFFICE' | 'AGENT',
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Actor> {
    const row = await db.user.findFirst({
      where: { id: user.userId, tenantId: user.tenantId },
      select: { name: true, agentId: true, accessRoleId: true },
    });
    return {
      tenantId: user.tenantId,
      userId: user.userId,
      name: row?.name ?? null,
      source,
      agentId: source === 'AGENT' ? (row?.agentId ?? null) : null,
      roleId: row?.accessRoleId ?? null,
      superAdmin: user.roles.includes('SUPER_ADMIN'),
      confirmed: [],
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
    await this.notifications.queue(tx, actor.tenantId, biltyId, 'BILTY_CREATED');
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
    // The company's rules for this step, on the bilty as it now is; a refusal rolls it all back.
    await this.checkRules(tx, actor, bilty.id, bilty.number, to);
    // The consignor and consignee hear about it (docs/PLAN.md 5.9), only if the step stands.
    const event = NOTIFICATION_EVENT_FOR_STATUS[to];
    if (event && !actor.quiet) await this.notifications.queue(tx, actor.tenantId, bilty.id, event);
  }

  /** Workflow rules for a step (docs/PLAN.md 9d, 3F-3). System changes are not checked. */
  private async checkRules(
    tx: Prisma.TransactionClient,
    actor: Actor,
    biltyId: string,
    number: string,
    to: ShipmentStatus,
  ) {
    if (actor.source === 'SYSTEM') return;
    const rules = await tx.workflowRule.findMany({
      where: { tenantId: actor.tenantId, toStatus: to, isActive: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!rules.length) return;
    const b = await tx.bilty.findUniqueOrThrow({
      where: { id: biltyId },
      include: {
        branch: { select: { code: true } },
        originStation: { select: { code: true } },
        destinationStation: { select: { code: true } },
        load: { select: { number: true, trainNumber: true, pwbNumber: true, mrNumber: true } },
      },
    });
    const [photos, podPhotos] = await Promise.all([
      tx.photo.count({ where: { biltyId, removedAt: null } }),
      tx.photo.count({ where: { biltyId, removedAt: null, category: 'POD' } }),
    ]);
    const custom = Object.fromEntries(
      Object.entries((b.customFields ?? {}) as Record<string, unknown>).filter(
        ([, v]) => v === null || ['string', 'number', 'boolean'].includes(typeof v),
      ),
    ) as FormulaScope;
    const scope: FormulaScope = {
      ...custom,
      mode: b.mode,
      payment_type: b.paymentType,
      delivery_type: b.deliveryType,
      risk_type: b.riskType,
      packages: b.packages,
      chargeable_weight: b.chargeableWeightGrams / 1000,
      declared_value: b.declaredValuePaise == null ? null : Number(b.declaredValuePaise) / 100,
      grand_total: b.grandTotalPaise / 100,
      still_due: Math.max(0, b.balancePaise - b.collectedPaise) / 100,
      origin: b.originStation?.code ?? '',
      destination: b.destinationStation?.code ?? '',
      branch: b.branch.code,
      vehicle_number: b.vehicleNumber ?? '',
      eway_bill: b.ewayBillNumber ?? '',
      invoice_number: b.invoiceNumber ?? '',
      consignee_mobile: b.consigneeMobile ?? '',
      load_number: b.load?.number ?? '',
      train_number: b.load?.trainNumber ?? b.vehicleNumber ?? '',
      pwb_number: b.load?.pwbNumber ?? '',
      mr_number: b.load?.mrNumber ?? '',
      receiver_name: b.receiverName ?? '',
      receiver_mobile: b.receiverMobile ?? '',
      photos,
      pod_photos: podPhotos,
    };
    const problem = workflowProblem(
      rules.map((r) => ({
        ...r,
        appliesTo: r.appliesTo as WorkflowAppliesTo,
      })),
      {
        scope,
        source: actor.source,
        roleId: actor.roleId ?? null,
        superAdmin: actor.superAdmin ?? false,
        confirmed: actor.confirmed ?? [],
      },
    );
    if (problem) throw new BadRequestException(`${number}: ${problem}`);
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
