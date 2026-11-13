import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  APPROVAL_STATUSES,
  type ApprovalDecision,
  type ApprovalDto,
  type ApprovalStatus,
  approvalDecisionSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ApprovalsService } from './approvals.service';

/** Approvals (decision 0031): anyone who sees bilties sees them; bilties: Full decides. */
@Controller('approvals')
@Roles(...ADMIN_PANEL_ROLES)
@Can('bilties:VIEW')
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('status') status?: string,
    @Query('entityId') entityId?: string,
  ): Promise<ApprovalDto[]> {
    return this.approvals.list(user, {
      status: APPROVAL_STATUSES.find((s) => s === status) as ApprovalStatus | undefined,
      entityId: entityId && /^[0-9a-f-]{36}$/i.test(entityId) ? entityId : undefined,
    });
  }

  @Post(':id/decide')
  @Can('bilties:FULL')
  @HttpCode(204)
  async decide(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(approvalDecisionSchema)) body: ApprovalDecision,
  ): Promise<void> {
    await this.approvals.decide(user, id, body);
  }
}
