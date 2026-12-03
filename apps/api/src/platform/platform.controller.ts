import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  type BillingDto,
  type PlanDto,
  type PlanInput,
  type PlatformTenantDto,
  planInputSchema,
  type TenantPlanInput,
  tenantPlanSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PlansService } from './plans.service';

/**
 * The platform: plans and the companies using Railivo (decision 0072). Every route also checks
 * that the caller is a super admin of the platform company.
 */
@Controller('platform')
@Roles(...ADMIN_PANEL_ROLES)
@Can('settings:EDIT')
export class PlatformController {
  constructor(private readonly plans: PlansService) {}

  @Get('plans')
  async listPlans(@CurrentUser() user: CurrentUserContext): Promise<PlanDto[]> {
    await this.plans.assertPlatform(user);
    return this.plans.plans();
  }

  @Put('plans')
  savePlan(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(planInputSchema)) body: PlanInput,
  ): Promise<PlanDto> {
    return this.plans.savePlan(user, body);
  }

  @Get('tenants')
  tenants(@CurrentUser() user: CurrentUserContext): Promise<PlatformTenantDto[]> {
    return this.plans.tenants(user);
  }

  @Put('tenants/:id/plan')
  setPlan(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(tenantPlanSchema)) body: TenantPlanInput,
  ): Promise<PlatformTenantDto> {
    return this.plans.setTenantPlan(user, id, body);
  }
}

/** A company's own plan and use (Settings → Plan and billing). */
@Controller('billing')
@Roles(...ADMIN_PANEL_ROLES)
@Can('settings:VIEW')
export class BillingController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  billing(@CurrentUser() user: CurrentUserContext): Promise<BillingDto> {
    return this.plans.billing(user.tenantId);
  }
}
