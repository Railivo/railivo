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
  approveChargesSchema,
  type BillingCycle,
  cancelLoadingPaymentSchema,
  currentPeriod,
  LOADING_CHARGE_STATUSES,
  type LoadingAgentBalance,
  type LoadingChargeDto,
  type LoadingChargeInput,
  type LoadingChargeStatus,
  type LoadingPaymentDto,
  type LoadingPaymentInput,
  type LoadingStatement,
  loadingAgentSettingsSchema,
  loadingChargeInputSchema,
  loadingPaymentInputSchema,
  rejectChargeSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { LoadingChargesService } from './loading-charges.service';

const UUID = /^[0-9a-f-]{36}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Loading charges and payments to loading agents, from the office (docs/PLAN.md 5.5a). */
@Controller()
@Roles(...ADMIN_PANEL_ROLES)
export class LoadingChargesController {
  constructor(private readonly charges: LoadingChargesService) {}

  @Get('loading-charges')
  @Can('loads:VIEW')
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('loadId') loadId?: string,
    @Query('dispatchId') dispatchId?: string,
    @Query('agentId') agentId?: string,
    @Query('status') status?: string,
  ): Promise<LoadingChargeDto[]> {
    const id = (v?: string) => (v && UUID.test(v) ? v : undefined);
    return this.charges.list(user, {
      loadId: id(loadId),
      dispatchId: id(dispatchId),
      agentId: id(agentId),
      status: LOADING_CHARGE_STATUSES.includes(status as LoadingChargeStatus)
        ? (status as LoadingChargeStatus)
        : undefined,
    });
  }

  @Get('loading-charges/types')
  @Can('loads:VIEW')
  types(@CurrentUser() user: CurrentUserContext): Promise<string[]> {
    return this.charges.types(user.tenantId);
  }

  @Post('loading-charges')
  @Can('loads:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(loadingChargeInputSchema)) body: LoadingChargeInput,
  ): Promise<LoadingChargeDto> {
    return this.charges.create(user, body, 'OFFICE');
  }

  @Post('loading-charges/approve')
  @Can('loadingPayments:EDIT')
  @HttpCode(200)
  approve(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(approveChargesSchema)) body: { chargeIds: string[] },
  ): Promise<LoadingChargeDto[]> {
    return this.charges.approve(user, body.chargeIds);
  }

  @Post('loading-charges/:id/reject')
  @Can('loadingPayments:EDIT')
  @HttpCode(200)
  reject(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(rejectChargeSchema)) body: { reason: string },
  ): Promise<LoadingChargeDto> {
    return this.charges.reject(user, id, body.reason);
  }

  @Get('loading-agents')
  @Can('loadingPayments:VIEW')
  balances(@CurrentUser() user: CurrentUserContext): Promise<LoadingAgentBalance[]> {
    return this.charges.balances(user);
  }

  @Get('loading-agents/:agentId/statement')
  @Can('loadingPayments:VIEW')
  async statement(
    @CurrentUser() user: CurrentUserContext,
    @Param('agentId', ParseUUIDPipe) agentId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<LoadingStatement> {
    if (from && to && DATE.test(from) && DATE.test(to)) {
      return this.charges.statement(user.tenantId, agentId, from, to);
    }
    // Without dates: the agent's current billing period.
    const cycle =
      (await this.charges.balances(user)).find((b) => b.agent.id === agentId)?.billingCycle ??
      'MONTHLY';
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const period = currentPeriod(cycle, today);
    return this.charges.statement(user.tenantId, agentId, period.from, period.to);
  }

  @Put('loading-agents/:agentId')
  @Can('loadingPayments:EDIT')
  @HttpCode(204)
  async settings(
    @CurrentUser() user: CurrentUserContext,
    @Param('agentId', ParseUUIDPipe) agentId: string,
    @Body(new ZodValidationPipe(loadingAgentSettingsSchema)) body: { billingCycle: BillingCycle },
  ): Promise<void> {
    await this.charges.setBillingCycle(user, agentId, body.billingCycle);
  }

  @Post('loading-payments')
  @Can('loadingPayments:EDIT')
  pay(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(loadingPaymentInputSchema)) body: LoadingPaymentInput,
  ): Promise<LoadingPaymentDto> {
    return this.charges.recordPayment(user, body);
  }

  @Post('loading-payments/:id/cancel')
  @Can('loadingPayments:FULL')
  @HttpCode(200)
  cancelPayment(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(cancelLoadingPaymentSchema)) body: { reason: string },
  ): Promise<LoadingPaymentDto> {
    return this.charges.cancelPayment(user, id, body.reason);
  }
}

/** A loading agent's own charges, from the agent area. */
@Controller('agent/loading-charges')
@Roles(...AGENT_AREA_ROLES)
@Can('loads:VIEW')
export class AgentLoadingChargesController {
  constructor(private readonly charges: LoadingChargesService) {}

  @Get()
  mine(@CurrentUser() user: CurrentUserContext) {
    return this.charges.mine(user);
  }

  @Post()
  @Can('loads:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(loadingChargeInputSchema)) body: LoadingChargeInput,
  ): Promise<LoadingChargeDto> {
    return this.charges.create(user, body, 'AGENT');
  }
}
