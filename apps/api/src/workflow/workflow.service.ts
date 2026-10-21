import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type ShipmentStatus,
  type WorkflowAppliesTo,
  type WorkflowChecklistDto,
  type WorkflowRuleDto,
  type WorkflowRuleInput,
  type WorkflowStepDto,
  type WorkflowStepInput,
  workflowFormulaProblem,
} from '@railivo/shared';
import { branchScope } from '../access/access.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ShipmentEventsService } from '../shipments/shipment-events.service';

type RuleRow = Prisma.WorkflowRuleGetPayload<object>;

/**
 * Workflow rules and sub-steps (docs/PLAN.md 9d, 3F-3). Rules are checked in
 * ShipmentEventsService.transition; this service keeps them and the sub-steps.
 */
@Injectable()
export class WorkflowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: ShipmentEventsService,
  ) {}

  /* ----- Rules ----- */

  async rules(tenantId: string): Promise<WorkflowRuleDto[]> {
    const rows = await this.prisma.workflowRule.findMany({
      where: { tenantId },
      orderBy: [{ toStatus: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(toRuleDto);
  }

  async saveRule(
    user: CurrentUserContext,
    id: string | null,
    input: WorkflowRuleInput,
  ): Promise<WorkflowRuleDto> {
    // Conditions may use the company's bilty custom fields too.
    const customKeys = (
      await this.prisma.customField.findMany({
        where: { tenantId: user.tenantId, entity: 'BILTY' },
        select: { key: true },
      })
    ).map((f) => f.key);
    for (const key of ['when', 'require'] as const) {
      const src = input[key];
      const problem = src ? workflowFormulaProblem(src, customKeys) : null;
      if (problem)
        throw new BadRequestException(`${key === 'when' ? 'Only when' : 'Check'}: ${problem}`);
    }
    if (input.roleIds.length) {
      const found = await this.prisma.accessRole.count({
        where: { tenantId: user.tenantId, id: { in: input.roleIds } },
      });
      if (found !== new Set(input.roleIds).size) throw new NotFoundException('Role not found');
    }
    const data = {
      name: input.name,
      toStatus: input.toStatus,
      appliesTo: input.appliesTo,
      when: input.when ?? null,
      require: input.require ?? null,
      message: input.message ?? null,
      checklist: input.checklist,
      roleIds: input.roleIds,
      isActive: input.isActive,
    };
    const row = await this.prisma.$transaction(async (tx) => {
      let saved: RuleRow;
      if (id) {
        const before = await tx.workflowRule.findFirst({ where: { id, tenantId: user.tenantId } });
        if (!before) throw new NotFoundException('Rule not found');
        saved = await tx.workflowRule.update({ where: { id }, data });
      } else {
        saved = await tx.workflowRule.create({ data: { tenantId: user.tenantId, ...data } });
      }
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: id ? 'workflow.rule_updated' : 'workflow.rule_created',
          entityType: 'WorkflowRule',
          entityId: saved.id,
          data: toJson(data),
        },
        tx,
      );
      return saved;
    });
    return toRuleDto(row);
  }

  /** The checklists to tick before a step, for the screens that make it. */
  async checklists(
    tenantId: string,
    status: ShipmentStatus,
    source: 'OFFICE' | 'AGENT',
  ): Promise<WorkflowChecklistDto[]> {
    const rows = await this.prisma.workflowRule.findMany({
      where: {
        tenantId,
        toStatus: status,
        isActive: true,
        appliesTo: { in: ['ANY', source] },
        NOT: { checklist: { isEmpty: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => ({ ruleId: r.id, name: r.name, items: r.checklist }));
  }

  /* ----- Sub-steps ----- */

  async steps(tenantId: string): Promise<WorkflowStepDto[]> {
    const rows = await this.prisma.workflowStep.findMany({
      where: { tenantId },
      orderBy: [{ status: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      status: r.status,
      name: r.name,
      sortOrder: r.sortOrder,
      isActive: r.isActive,
    }));
  }

  async saveStep(
    user: CurrentUserContext,
    id: string | null,
    input: WorkflowStepInput,
  ): Promise<WorkflowStepDto> {
    const clash = await this.prisma.workflowStep.findFirst({
      where: {
        tenantId: user.tenantId,
        status: input.status,
        name: input.name,
        NOT: id ? { id } : undefined,
      },
    });
    if (clash)
      throw new BadRequestException('There is already a step with this name for this status');
    const row = await this.prisma.$transaction(async (tx) => {
      let saved: Prisma.WorkflowStepGetPayload<object>;
      if (id) {
        const before = await tx.workflowStep.findFirst({ where: { id, tenantId: user.tenantId } });
        if (!before) throw new NotFoundException('Step not found');
        saved = await tx.workflowStep.update({ where: { id }, data: input });
      } else {
        saved = await tx.workflowStep.create({ data: { tenantId: user.tenantId, ...input } });
      }
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: id ? 'workflow.step_updated' : 'workflow.step_created',
          entityType: 'WorkflowStep',
          entityId: saved.id,
          data: toJson(input),
        },
        tx,
      );
      return saved;
    });
    return {
      id: row.id,
      status: row.status,
      name: row.name,
      sortOrder: row.sortOrder,
      isActive: row.isActive,
    };
  }

  /** Records a sub-step as done on a bilty, in its current status, once. */
  async markStep(user: CurrentUserContext, biltyId: string, stepId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const bilty = await tx.bilty.findFirst({
        where: { id: biltyId, tenantId: user.tenantId, ...branchScope(user.branchIds) },
      });
      if (!bilty) throw new NotFoundException('Bilty not found');
      const step = await tx.workflowStep.findFirst({
        where: { id: stepId, tenantId: user.tenantId, isActive: true },
      });
      if (!step) throw new NotFoundException('Step not found');
      if (step.status !== bilty.status) {
        throw new BadRequestException(`"${step.name}" is a step of another status`);
      }
      const done = await tx.biltyEvent.findFirst({
        where: {
          biltyId,
          toStatus: bilty.status,
          label: step.name,
          createdAt: { gte: await this.since(tx, biltyId, bilty.status) },
        },
      });
      if (done) throw new BadRequestException(`"${step.name}" is already done`);
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      await this.events.recordStep(tx, actor, bilty, step.name);
    });
  }

  /** When the bilty last reached its current status, so a step counts once per visit. */
  private async since(tx: Prisma.TransactionClient, biltyId: string, status: ShipmentStatus) {
    const reached = await tx.biltyEvent.findFirst({
      where: { biltyId, toStatus: status, label: null },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    return reached?.createdAt ?? new Date(0);
  }
}

function toRuleDto(r: RuleRow): WorkflowRuleDto {
  return {
    id: r.id,
    name: r.name,
    toStatus: r.toStatus,
    appliesTo: r.appliesTo as WorkflowAppliesTo,
    when: r.when,
    require: r.require,
    message: r.message,
    checklist: r.checklist,
    roleIds: r.roleIds,
    isActive: r.isActive,
  };
}
