import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  BILTY_CANCEL_ROLES,
  BILTY_EDITOR_ROLES,
  type BiltyDto,
  type BiltyInput,
  type BiltyListItem,
  biltyCancelSchema,
  biltyInputSchema,
  SHIPMENT_STATUSES,
  type ShipmentStatus,
  TRANSPORT_MODES,
  type TransportMode,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { BiltiesService } from './bilties.service';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

@Controller('bilties')
@Roles(...ADMIN_PANEL_ROLES)
export class BiltiesController {
  constructor(private readonly bilties: BiltiesService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('mode') mode?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<BiltyListItem[]> {
    return this.bilties.list(user.tenantId, {
      search,
      status: SHIPMENT_STATUSES.includes(status as ShipmentStatus)
        ? (status as ShipmentStatus)
        : undefined,
      mode: TRANSPORT_MODES.includes(mode as TransportMode) ? (mode as TransportMode) : undefined,
      from: from && DATE.test(from) ? from : undefined,
      to: to && DATE.test(to) ? to : undefined,
    });
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BiltyDto> {
    return this.bilties.get(user.tenantId, id);
  }

  @Post()
  @Roles(...BILTY_EDITOR_ROLES)
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(biltyInputSchema)) body: BiltyInput,
  ): Promise<BiltyDto> {
    return this.bilties.create(user, body);
  }

  @Put(':id')
  @Roles(...BILTY_EDITOR_ROLES)
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(biltyInputSchema)) body: BiltyInput,
  ): Promise<BiltyDto> {
    return this.bilties.update(user, id, body);
  }

  @Post(':id/cancel')
  @Roles(...BILTY_CANCEL_ROLES)
  cancel(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(biltyCancelSchema)) body: { reason: string },
  ): Promise<BiltyDto> {
    return this.bilties.cancel(user, id, body.reason);
  }
}
