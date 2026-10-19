import {
  Body,
  Controller,
  Delete,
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
  BILTY_EDITOR_ROLES,
  ewayUpdatedSchema,
  LOAD_STATUSES,
  type LoadDto,
  type LoadInput,
  type LoadListItem,
  type LoadStatus,
  loadBiltiesSchema,
  loadInputSchema,
  markLoadedSchema,
  type OpsTasks,
  receiveSchema,
  statusNoteSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { LoadsService } from './loads.service';

/** Loads managed from the office (admin panel). */
@Controller()
@Roles(...ADMIN_PANEL_ROLES)
export class LoadsController {
  constructor(private readonly loads: LoadsService) {}

  @Get('loads')
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('status') status?: string,
  ): Promise<LoadListItem[]> {
    const valid = LOAD_STATUSES.includes(status as LoadStatus) ? (status as LoadStatus) : undefined;
    return this.loads.list(user.tenantId, valid);
  }

  @Get('loads/:id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<LoadDto> {
    return this.loads.get(user.tenantId, id);
  }

  @Get('loads/:id/eligible-bilties')
  eligible(@CurrentUser() user: CurrentUserContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.loads.eligibleBilties(user.tenantId, id);
  }

  @Post('loads')
  @Roles(...BILTY_EDITOR_ROLES)
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(loadInputSchema)) body: LoadInput,
  ): Promise<LoadDto> {
    return this.loads.create(user, body);
  }

  @Put('loads/:id')
  @Roles(...BILTY_EDITOR_ROLES)
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(loadInputSchema)) body: LoadInput,
  ): Promise<LoadDto> {
    return this.loads.update(user, id, body);
  }

  @Post('loads/:id/bilties')
  @Roles(...BILTY_EDITOR_ROLES)
  @HttpCode(200)
  addBilties(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(loadBiltiesSchema)) body: { biltyIds: string[] },
  ): Promise<LoadDto> {
    return this.loads.addBilties(user, id, body.biltyIds);
  }

  @Delete('loads/:id/bilties/:biltyId')
  @Roles(...BILTY_EDITOR_ROLES)
  removeBilty(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('biltyId', ParseUUIDPipe) biltyId: string,
  ): Promise<LoadDto> {
    return this.loads.removeBilty(user, id, biltyId);
  }

  @Post('loads/:id/cancel')
  @Roles(...BILTY_EDITOR_ROLES)
  @HttpCode(200)
  cancel(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<LoadDto> {
    return this.loads.cancel(user, id);
  }

  @Post('loads/:id/loaded')
  @Roles(...BILTY_EDITOR_ROLES)
  @HttpCode(200)
  loaded(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(markLoadedSchema)) body: { reportedBy: string; note?: string },
  ): Promise<LoadDto> {
    return this.loads.markLoaded(user, id, body.reportedBy, body.note, 'OFFICE');
  }

  @Post('loads/:id/departed')
  @Roles(...BILTY_EDITOR_ROLES)
  @HttpCode(200)
  departed(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(statusNoteSchema)) body: { note?: string },
  ): Promise<LoadDto> {
    return this.loads.markDeparted(user, id, body.note, 'OFFICE');
  }

  @Post('loads/:id/arrived')
  @Roles(...BILTY_EDITOR_ROLES)
  @HttpCode(200)
  arrived(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(statusNoteSchema)) body: { note?: string },
  ): Promise<LoadDto> {
    return this.loads.markArrived(user, id, body.note, 'OFFICE');
  }

  @Post('loads/:id/receive')
  @Roles(...BILTY_EDITOR_ROLES)
  @HttpCode(200)
  receive(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(receiveSchema)) body: { biltyIds?: string[]; note?: string },
  ): Promise<LoadDto> {
    return this.loads.receive(user, id, body.biltyIds, body.note, 'OFFICE');
  }

  @Post('bilties/eway-updated')
  @Roles(...BILTY_EDITOR_ROLES)
  @HttpCode(204)
  async ewayUpdated(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(ewayUpdatedSchema)) body: { biltyIds: string[] },
  ): Promise<void> {
    await this.loads.markEwayUpdated(user, body.biltyIds);
  }

  @Get('tasks')
  tasks(@CurrentUser() user: CurrentUserContext): Promise<OpsTasks> {
    return this.loads.tasks(user.tenantId);
  }
}

/** What agents can do with loads at their stations, from the agent area. */
@Controller('agent/loads')
@Roles(...AGENT_AREA_ROLES)
export class AgentLoadsController {
  constructor(private readonly loads: LoadsService) {}

  @Get()
  list(@CurrentUser() user: CurrentUserContext): Promise<LoadListItem[]> {
    return this.loads.agentLoads(user);
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<LoadDto> {
    return this.loads.getForAgent(user, id);
  }

  @Post(':id/loaded')
  @HttpCode(200)
  loaded(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(statusNoteSchema)) body: { note?: string },
  ): Promise<LoadDto> {
    return this.loads.markLoaded(user, id, 'Agent (agent area)', body.note, 'AGENT');
  }

  @Post(':id/arrived')
  @HttpCode(200)
  arrived(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(statusNoteSchema)) body: { note?: string },
  ): Promise<LoadDto> {
    return this.loads.markArrived(user, id, body.note, 'AGENT');
  }

  @Post(':id/receive')
  @HttpCode(200)
  receive(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(receiveSchema)) body: { biltyIds?: string[]; note?: string },
  ): Promise<LoadDto> {
    return this.loads.receive(user, id, body.biltyIds, body.note, 'AGENT');
  }
}
