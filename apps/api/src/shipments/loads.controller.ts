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
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { LoadsService } from './loads.service';

/** Loads managed from the office (admin panel). */
@Controller()
@Roles(...ADMIN_PANEL_ROLES)
@Can('loads:VIEW')
export class LoadsController {
  constructor(private readonly loads: LoadsService) {}

  @Get('loads')
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('status') status?: string,
  ): Promise<LoadListItem[]> {
    const valid = LOAD_STATUSES.includes(status as LoadStatus) ? (status as LoadStatus) : undefined;
    return this.loads.list(user.tenantId, valid, user.branchIds);
  }

  @Get('loads/:id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<LoadDto> {
    return this.loads.get(user.tenantId, id, user.branchIds);
  }

  @Get('loads/:id/eligible-bilties')
  @Can('loads:EDIT')
  eligible(@CurrentUser() user: CurrentUserContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.loads.eligibleBilties(user.tenantId, id, user.branchIds);
  }

  @Post('loads')
  @Can('loads:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(loadInputSchema)) body: LoadInput,
  ): Promise<LoadDto> {
    return this.loads.create(user, body);
  }

  @Put('loads/:id')
  @Can('loads:EDIT')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(loadInputSchema)) body: LoadInput,
  ): Promise<LoadDto> {
    return this.loads.update(user, id, body);
  }

  @Post('loads/:id/bilties')
  @Can('loads:EDIT')
  @HttpCode(200)
  addBilties(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(loadBiltiesSchema)) body: { biltyIds: string[] },
  ): Promise<LoadDto> {
    return this.loads.addBilties(user, id, body.biltyIds);
  }

  @Delete('loads/:id/bilties/:biltyId')
  @Can('loads:EDIT')
  removeBilty(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('biltyId', ParseUUIDPipe) biltyId: string,
  ): Promise<LoadDto> {
    return this.loads.removeBilty(user, id, biltyId);
  }

  @Post('loads/:id/cancel')
  @Can('loads:FULL')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<LoadDto> {
    return this.loads.cancel(user, id);
  }

  @Post('loads/:id/loaded')
  @Can('loads:EDIT')
  @HttpCode(200)
  loaded(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(markLoadedSchema)) body: { reportedBy: string; note?: string },
  ): Promise<LoadDto> {
    return this.loads.markLoaded(user, id, body.reportedBy, body.note, 'OFFICE');
  }

  @Post('loads/:id/departed')
  @Can('loads:EDIT')
  @HttpCode(200)
  departed(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(statusNoteSchema)) body: { note?: string },
  ): Promise<LoadDto> {
    return this.loads.markDeparted(user, id, body.note, 'OFFICE');
  }

  @Post('loads/:id/arrived')
  @Can('loads:EDIT')
  @HttpCode(200)
  arrived(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(statusNoteSchema)) body: { note?: string },
  ): Promise<LoadDto> {
    return this.loads.markArrived(user, id, body.note, 'OFFICE');
  }

  @Post('loads/:id/receive')
  @Can('loads:EDIT')
  @HttpCode(200)
  receive(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(receiveSchema)) body: { biltyIds?: string[]; note?: string },
  ): Promise<LoadDto> {
    return this.loads.receive(user, id, body.biltyIds, body.note, 'OFFICE');
  }

  @Post('bilties/eway-updated')
  @Can('loads:EDIT')
  @HttpCode(204)
  async ewayUpdated(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(ewayUpdatedSchema)) body: { biltyIds: string[] },
  ): Promise<void> {
    await this.loads.markEwayUpdated(user, body.biltyIds);
  }

  @Get('tasks')
  @Can('tasks:VIEW')
  tasks(@CurrentUser() user: CurrentUserContext): Promise<OpsTasks> {
    return this.loads.tasks(user.tenantId, user.branchIds);
  }
}

/** What agents can do with loads at their stations, from the agent area. */
@Controller('agent/loads')
@Roles(...AGENT_AREA_ROLES)
@Can('loads:VIEW')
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
  @Can('loads:EDIT')
  @HttpCode(200)
  loaded(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(statusNoteSchema)) body: { note?: string },
  ): Promise<LoadDto> {
    return this.loads.markLoaded(user, id, 'Agent (agent area)', body.note, 'AGENT');
  }

  @Post(':id/arrived')
  @Can('loads:EDIT')
  @HttpCode(200)
  arrived(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(statusNoteSchema)) body: { note?: string },
  ): Promise<LoadDto> {
    return this.loads.markArrived(user, id, body.note, 'AGENT');
  }

  @Post(':id/receive')
  @Can('loads:EDIT')
  @HttpCode(200)
  receive(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(receiveSchema)) body: { biltyIds?: string[]; note?: string },
  ): Promise<LoadDto> {
    return this.loads.receive(user, id, body.biltyIds, body.note, 'AGENT');
  }
}
