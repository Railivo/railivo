import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  type StationDto,
  type StationInput,
  stationInputSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { StationsService } from './stations.service';

@Controller('stations')
@Roles(...ADMIN_PANEL_ROLES)
@Can('masters:VIEW', 'bilties:EDIT', 'loads:VIEW')
export class StationsController {
  constructor(private readonly stations: StationsService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('search') search?: string,
  ): Promise<StationDto[]> {
    return this.stations.list(user.tenantId, search);
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StationDto> {
    return this.stations.get(user.tenantId, id);
  }

  @Post()
  @Can('masters:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(stationInputSchema)) body: StationInput,
  ): Promise<StationDto> {
    return this.stations.create(user, body);
  }

  @Put(':id')
  @Can('masters:EDIT')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(stationInputSchema)) body: StationInput,
  ): Promise<StationDto> {
    return this.stations.update(user, id, body);
  }
}
