import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  AGENT_AREA_ROLES,
  SHIPMENT_STATUSES,
  type ShipmentStatus,
  type WorkflowChecklistDto,
  type WorkflowRuleDto,
  type WorkflowRuleInput,
  type WorkflowStepDto,
  type WorkflowStepInput,
  workflowRuleInputSchema,
  workflowStepInputSchema,
} from '@railivo/shared';
import { z } from 'zod';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Feature } from '../platform/feature.guard';
import { WorkflowService } from './workflow.service';

/** Settings → Workflow: rules per status step and sub-steps (docs/PLAN.md 9d, 3F-3). */
@Controller('workflow')
@Roles(...ADMIN_PANEL_ROLES)
@Can('settings:VIEW')
export class WorkflowController {
  constructor(private readonly workflow: WorkflowService) {}

  @Get('rules')
  rules(@CurrentUser() user: CurrentUserContext): Promise<WorkflowRuleDto[]> {
    return this.workflow.rules(user.tenantId);
  }

  @Feature('customisation')
  @Post('rules')
  @Can('settings:EDIT')
  createRule(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(workflowRuleInputSchema)) body: WorkflowRuleInput,
  ): Promise<WorkflowRuleDto> {
    return this.workflow.saveRule(user, null, body);
  }

  @Feature('customisation')
  @Put('rules/:id')
  @Can('settings:EDIT')
  updateRule(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(workflowRuleInputSchema)) body: WorkflowRuleInput,
  ): Promise<WorkflowRuleDto> {
    return this.workflow.saveRule(user, id, body);
  }

  @Get('steps')
  @Can('settings:VIEW', 'bilties:VIEW')
  steps(@CurrentUser() user: CurrentUserContext): Promise<WorkflowStepDto[]> {
    return this.workflow.steps(user.tenantId);
  }

  @Feature('customisation')
  @Post('steps')
  @Can('settings:EDIT')
  createStep(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(workflowStepInputSchema)) body: WorkflowStepInput,
  ): Promise<WorkflowStepDto> {
    return this.workflow.saveStep(user, null, body);
  }

  @Feature('customisation')
  @Put('steps/:id')
  @Can('settings:EDIT')
  updateStep(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(workflowStepInputSchema)) body: WorkflowStepInput,
  ): Promise<WorkflowStepDto> {
    return this.workflow.saveStep(user, id, body);
  }
}

/** Checklists before a step, for the office and the agent area alike. */
@Controller('workflow-checklists')
@Roles(...ADMIN_PANEL_ROLES, ...AGENT_AREA_ROLES)
@Can('bilties:VIEW', 'loads:VIEW', 'deliveries:VIEW')
export class WorkflowChecklistsController {
  constructor(private readonly workflow: WorkflowService) {}

  @Get()
  checklists(
    @CurrentUser() user: CurrentUserContext,
    @Query('status') status: string,
    @Query('source') source?: string,
  ): Promise<WorkflowChecklistDto[]> {
    const s = SHIPMENT_STATUSES.find((x) => x === status) as ShipmentStatus | undefined;
    if (!s) return Promise.resolve([]);
    return this.workflow.checklists(user.tenantId, s, source === 'AGENT' ? 'AGENT' : 'OFFICE');
  }
}

/** Marking a company's own sub-step (e.g. "Packed") done on a bilty. */
@Controller('bilties')
@Roles(...ADMIN_PANEL_ROLES)
@Can('bilties:EDIT')
export class BiltyStepsController {
  constructor(private readonly workflow: WorkflowService) {}

  @Post(':id/steps')
  @HttpCode(204)
  async markStep(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(z.object({ stepId: z.uuid() }))) body: { stepId: string },
  ): Promise<void> {
    await this.workflow.markStep(user, id, body.stepId);
  }
}
