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
  DISPATCH_STATUSES,
  type DispatchableBilty,
  type DispatchDto,
  type DispatchInput,
  type DispatchListItem,
  type DispatchStatus,
  type DispatchUpdate,
  dispatchBiltiesSchema,
  dispatchInputSchema,
  dispatchUpdateSchema,
  type HubDto,
  type HubInput,
  type HubLoadInput,
  hubInputSchema,
  hubLoadSchema,
  hubReceiveSchema,
  type LoadDto,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { LoadsService } from '../shipments/loads.service';
import { HubsService } from './hubs.service';

/** Loading hubs and dispatches, from the office (docs/PLAN.md 5.5a). */
@Controller()
@Roles(...ADMIN_PANEL_ROLES)
@Can('loads:VIEW')
export class HubsController {
  constructor(
    private readonly hubs: HubsService,
    private readonly loads: LoadsService,
  ) {}

  @Get('hubs')
  list(@CurrentUser() user: CurrentUserContext): Promise<HubDto[]> {
    return this.hubs.listHubs(user.tenantId);
  }

  @Get('hubs/:id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<HubDto> {
    return this.hubs.getHub(user.tenantId, id);
  }

  @Post('hubs')
  @Can('masters:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(hubInputSchema)) body: HubInput,
  ): Promise<HubDto> {
    return this.hubs.createHub(user, body);
  }

  @Put('hubs/:id')
  @Can('masters:EDIT')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(hubInputSchema)) body: HubInput,
  ): Promise<HubDto> {
    return this.hubs.updateHub(user, id, body);
  }

  @Post('hubs/loads')
  @Can('loads:EDIT')
  createLoad(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(hubLoadSchema)) body: HubLoadInput,
  ): Promise<LoadDto> {
    return this.loads.createHubLoad(user, body, 'OFFICE');
  }

  @Get('hub-dispatches')
  dispatches(
    @CurrentUser() user: CurrentUserContext,
    @Query('status') status?: string,
    @Query('hubId') hubId?: string,
  ): Promise<DispatchListItem[]> {
    const valid = DISPATCH_STATUSES.includes(status as DispatchStatus)
      ? (status as DispatchStatus)
      : undefined;
    const hub = hubId && /^[0-9a-f-]{36}$/i.test(hubId) ? hubId : undefined;
    return this.hubs.listDispatches(user.tenantId, { status: valid, hubId: hub }, user.branchIds);
  }

  @Get('hub-dispatches/dispatchable')
  @Can('loads:EDIT')
  dispatchable(
    @CurrentUser() user: CurrentUserContext,
    @Query('branchId', ParseUUIDPipe) branchId: string,
  ): Promise<DispatchableBilty[]> {
    return this.hubs.dispatchableBilties(user.tenantId, branchId, user.branchIds);
  }

  @Get('hub-dispatches/:id')
  dispatch(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DispatchDto> {
    return this.hubs.getDispatch(user.tenantId, id, user.branchIds);
  }

  @Post('hub-dispatches')
  @Can('loads:EDIT')
  createDispatch(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(dispatchInputSchema)) body: DispatchInput,
  ): Promise<DispatchDto> {
    return this.hubs.createDispatch(user, body);
  }

  @Put('hub-dispatches/:id')
  @Can('loads:EDIT')
  updateDispatch(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(dispatchUpdateSchema)) body: DispatchUpdate,
  ): Promise<DispatchDto> {
    return this.hubs.updateDispatch(user, id, body);
  }

  @Post('hub-dispatches/:id/bilties')
  @Can('loads:EDIT')
  @HttpCode(200)
  addBilties(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(dispatchBiltiesSchema)) body: { biltyIds: string[] },
  ): Promise<DispatchDto> {
    return this.hubs.addBilties(user, id, body.biltyIds);
  }

  @Delete('hub-dispatches/:id/bilties/:biltyId')
  @Can('loads:EDIT')
  removeBilty(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('biltyId', ParseUUIDPipe) biltyId: string,
  ): Promise<DispatchDto> {
    return this.hubs.removeBilty(user, id, biltyId);
  }

  @Post('hub-dispatches/:id/receive')
  @Can('loads:EDIT')
  @HttpCode(200)
  receive(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(hubReceiveSchema)) body: { biltyIds?: string[]; note?: string },
  ): Promise<DispatchDto> {
    return this.hubs.receive(user, id, body.biltyIds, body.note, 'OFFICE');
  }

  @Post('hub-dispatches/:id/cancel')
  @Can('loads:FULL')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DispatchDto> {
    return this.hubs.cancel(user, id);
  }
}

/** What loading agents do at their hub, from the agent area. */
@Controller('agent/hub')
@Roles(...AGENT_AREA_ROLES)
@Can('loads:VIEW')
export class AgentHubController {
  constructor(
    private readonly hubs: HubsService,
    private readonly loads: LoadsService,
  ) {}

  @Get()
  hubList(@CurrentUser() user: CurrentUserContext): Promise<HubDto[]> {
    return this.hubs.agentHubs(user);
  }

  @Get('dispatches')
  dispatches(@CurrentUser() user: CurrentUserContext): Promise<DispatchListItem[]> {
    return this.hubs.agentDispatches(user);
  }

  @Get('dispatches/:id')
  dispatch(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DispatchDto> {
    return this.hubs.getForAgent(user, id);
  }

  @Post('dispatches/:id/receive')
  @Can('loads:EDIT')
  @HttpCode(200)
  receive(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(hubReceiveSchema)) body: { biltyIds?: string[]; note?: string },
  ): Promise<DispatchDto> {
    return this.hubs.receive(user, id, body.biltyIds, body.note, 'AGENT');
  }

  @Post('loads')
  @Can('loads:EDIT')
  createLoad(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(hubLoadSchema)) body: HubLoadInput,
  ): Promise<LoadDto> {
    return this.loads.createHubLoad(user, body, 'AGENT');
  }
}
