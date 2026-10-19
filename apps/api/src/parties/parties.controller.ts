import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  type PartyDto,
  type PartyInput,
  partyInputSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PartiesService } from './parties.service';

@Controller('parties')
@Roles(...ADMIN_PANEL_ROLES)
@Can('parties:VIEW', 'bilties:EDIT')
export class PartiesController {
  constructor(private readonly parties: PartiesService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('search') search?: string,
    @Query('credit') credit?: string,
  ): Promise<PartyDto[]> {
    return this.parties.list(user.tenantId, search, credit === '1');
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PartyDto> {
    return this.parties.get(user.tenantId, id);
  }

  @Post()
  @Can('parties:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(partyInputSchema)) body: PartyInput,
  ): Promise<PartyDto> {
    return this.parties.create(user, body);
  }

  @Put(':id')
  @Can('parties:EDIT')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(partyInputSchema)) body: PartyInput,
  ): Promise<PartyDto> {
    return this.parties.update(user, id, body);
  }
}
