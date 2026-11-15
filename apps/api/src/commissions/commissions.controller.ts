import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  type CommissionOptionsDto,
  type CommissionRuleDto,
  type CommissionRuleInput,
  commissionRuleInputSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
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
