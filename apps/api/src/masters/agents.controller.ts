import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  type AgentDto,
  type AgentInput,
  agentInputSchema,
  MASTER_EDITOR_ROLES,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AgentsService } from './agents.service';

@Controller('agents')
@Roles(...ADMIN_PANEL_ROLES)
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('stationId', new ParseUUIDPipe({ optional: true })) stationId?: string,
  ): Promise<AgentDto[]> {
    return this.agents.list(user.tenantId, stationId);
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AgentDto> {
    return this.agents.get(user.tenantId, id);
  }

  @Post()
  @Roles(...MASTER_EDITOR_ROLES)
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(agentInputSchema)) body: AgentInput,
  ): Promise<AgentDto> {
    return this.agents.create(user, body);
  }

  @Put(':id')
  @Roles(...MASTER_EDITOR_ROLES)
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(agentInputSchema)) body: AgentInput,
  ): Promise<AgentDto> {
    return this.agents.update(user, id, body);
  }
}
