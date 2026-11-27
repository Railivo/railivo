import {
  Body,
  Controller,
  ForbiddenException,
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
  type AgentCommissionsDto,
  type CommissionOptionsDto,
  type CommissionPaymentDto,
  type CommissionPaymentInput,
  type CommissionRuleDto,
  type CommissionRuleInput,
  type CommissionsToPayDto,
  commissionMonth,
  commissionPaymentCancelSchema,
  commissionPaymentSchema,
  commissionRuleInputSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { CommissionsService } from './commissions.service';

/** Commission rules, a company setting (decision 0061). What was earned is a report. */
@Controller('commission-rules')
@Roles(...ADMIN_PANEL_ROLES)
export class CommissionsController {
  constructor(private readonly commissions: CommissionsService) {}

  @Get()
  @Can('settings:VIEW')
  list(@CurrentUser() user: CurrentUserContext): Promise<CommissionRuleDto[]> {
    return this.commissions.rules(user.tenantId);
  }

  @Get('options')
  @Can('settings:VIEW')
  options(@CurrentUser() user: CurrentUserContext): Promise<CommissionOptionsDto> {
    return this.commissions.options(user.tenantId);
  }

  @Post()
  @Can('settings:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(commissionRuleInputSchema)) body: CommissionRuleInput,
  ): Promise<CommissionRuleDto> {
    return this.commissions.createRule(user, body);
  }

  @Put(':id')
  @Can('settings:EDIT')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(commissionRuleInputSchema)) body: CommissionRuleInput,
  ): Promise<CommissionRuleDto> {
    return this.commissions.updateRule(user, id, body);
  }
}

/** Paying commissions to agents and staff (decision 0065): an accounts task. */
@Controller('commission-payouts')
@Roles(...ADMIN_PANEL_ROLES)
export class CommissionPayoutsController {
  constructor(private readonly commissions: CommissionsService) {}

  @Get()
  @Can('accounts:VIEW')
  list(@CurrentUser() user: CurrentUserContext): Promise<CommissionsToPayDto> {
    return this.commissions.toPay(user.tenantId);
  }

  @Post()
  @Can('accounts:EDIT')
  pay(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(commissionPaymentSchema)) body: CommissionPaymentInput,
  ): Promise<CommissionPaymentDto> {
    return this.commissions.pay(user, body);
  }

  @Post(':id/cancel')
  @Can('accounts:FULL')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(commissionPaymentCancelSchema)) body: { reason: string },
  ): Promise<CommissionPaymentDto> {
    return this.commissions.cancelPayment(user, id, body.reason);
  }
}

/** An agent's own commissions, in the agent area (decision 0064). */
@Controller('agent')
@Roles(...AGENT_AREA_ROLES)
@Can('deliveries:VIEW')
export class AgentCommissionsController {
  constructor(
    private readonly commissions: CommissionsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('commissions')
  async mine(
    @CurrentUser() user: CurrentUserContext,
    @Query('month') month?: string,
  ): Promise<AgentCommissionsDto> {
    const me = await this.prisma.user.findFirst({
      where: { id: user.userId, tenantId: user.tenantId },
      select: { agentId: true },
    });
    if (!me?.agentId) throw new ForbiddenException('Your login is not linked to an agent');
    return this.commissions.forAgent(user.tenantId, me.agentId, commissionMonth(month));
  }
}
