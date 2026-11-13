import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  AGENT_AREA_ROLES,
  type AgentWorkDto,
  type WorkResponseInput,
  workResponseSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { RequirementsService } from './requirements.service';

/**
 * Work the office gave to an agent (decision 0044): pickups and bookings from requirements,
 * answered from the agent area like a leaseholder does (decision 0042).
 */
@Controller('agent/work')
@Roles(...AGENT_AREA_ROLES)
@Can('bilties:VIEW')
export class AgentWorkController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requirements: RequirementsService,
    private readonly settings: SettingsService,
  ) {}

  @Get()
  async list(@CurrentUser() user: CurrentUserContext): Promise<AgentWorkDto> {
    const agent = await this.agent(user);
    const [work, profile] = await Promise.all([
      this.requirements.assignedTo(user.tenantId, { type: 'AGENT', id: agent.id }),
      this.settings.ensureDefaults(user.tenantId),
    ]);
    return {
      company: { name: profile.brandName ?? profile.legalName, phone: profile.phone },
      work,
    };
  }

  @Post(':id/respond')
  @HttpCode(204)
  async respond(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(workResponseSchema)) body: WorkResponseInput,
  ): Promise<void> {
    const agent = await this.agent(user);
    await this.requirements.respond(
      user,
      { type: 'AGENT', id: agent.id, name: agent.name },
      id,
      body,
    );
  }

  /** The agent of the signed-in login; station staff work for the same agent. */
  private async agent(user: CurrentUserContext) {
    const me = await this.prisma.user.findFirst({
      where: { id: user.userId, tenantId: user.tenantId, isActive: true },
      select: { agent: { select: { id: true, name: true, isActive: true } } },
    });
    if (!me?.agent?.isActive) {
      throw new ForbiddenException(
        'Your login is not linked to an active agent. Contact the office.',
      );
    }
    return me.agent;
  }
}
