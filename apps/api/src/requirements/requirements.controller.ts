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
  REQUIREMENT_SOURCES,
  REQUIREMENT_STATUSES,
  type RequirementAssignInput,
  type RequirementDeclineInput,
  type RequirementDto,
  type RequirementHistoryEntry,
  type RequirementInput,
  type RequirementSource,
  type RequirementStatus,
  requirementAssignSchema,
  requirementDeclineSchema,
  requirementInputSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { RequirementsService } from './requirements.service';

/** Requirements (decision 0036): who can book bilties handles them. */
@Controller('requirements')
@Roles(...ADMIN_PANEL_ROLES)
@Can('bilties:VIEW')
export class RequirementsController {
  constructor(private readonly requirements: RequirementsService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('source') source?: string,
  ): Promise<RequirementDto[]> {
    return this.requirements.list(
      user,
      REQUIREMENT_STATUSES.includes(status as RequirementStatus)
        ? (status as RequirementStatus)
        : undefined,
      {
        search: search?.slice(0, 60),
        source: REQUIREMENT_SOURCES.includes(source as RequirementSource)
          ? (source as RequirementSource)
          : undefined,
      },
    );
  }

  /** How many are waiting for the office, for the menu badge. Before ':id' so it isn't read as one. */
  @Get('new-count')
  newCount(@CurrentUser() user: CurrentUserContext): Promise<{ count: number }> {
    return this.requirements.newCount(user);
  }

  @Get(':id/history')
  history(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RequirementHistoryEntry[]> {
    return this.requirements.history(user, id);
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RequirementDto> {
    return this.requirements.get(user, id);
  }

  @Post()
  @Can('bilties:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(requirementInputSchema)) body: RequirementInput,
  ): Promise<RequirementDto> {
    return this.requirements.create(user, body);
  }

  @Put(':id')
  @Can('bilties:EDIT')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(requirementInputSchema)) body: RequirementInput,
  ): Promise<RequirementDto> {
    return this.requirements.update(user, id, body);
  }

  @Post(':id/assign')
  @HttpCode(200)
  @Can('bilties:EDIT')
  assign(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(requirementAssignSchema)) body: RequirementAssignInput,
  ): Promise<RequirementDto> {
    return this.requirements.assign(user, id, body);
  }

  @Post(':id/release')
  @HttpCode(200)
  @Can('bilties:EDIT')
  release(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RequirementDto> {
    return this.requirements.release(user, id);
  }

  @Post(':id/decline')
  @HttpCode(200)
  @Can('bilties:EDIT')
  decline(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(requirementDeclineSchema)) body: RequirementDeclineInput,
  ): Promise<RequirementDto> {
    return this.requirements.decline(user, id, body.reason);
  }

  @Post(':id/reopen')
  @HttpCode(200)
  @Can('bilties:EDIT')
  reopen(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RequirementDto> {
    return this.requirements.reopen(user, id);
  }
}
