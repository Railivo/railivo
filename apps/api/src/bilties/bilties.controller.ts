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
  type BiltyDto,
  type BiltyInput,
  type BiltyListItem,
  biltyCancelSchema,
  biltyInputSchema,
  EXCEPTION_KINDS,
  type ExceptionAction,
  type ExceptionActionInput,
  type ExceptionKind,
  type ExceptionsDto,
  exceptionActionSchema,
  type QuickLookupDto,
  type QuickLookupInput,
  quickLookupSchema,
  SHIPMENT_STATUSES,
  type ShipmentStatus,
  TRANSPORT_MODES,
  type TransportMode,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { BiltiesService } from './bilties.service';
import { ExceptionsService } from './exceptions.service';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

@Controller('bilties')
@Roles(...ADMIN_PANEL_ROLES)
@Can('bilties:VIEW')
export class BiltiesController {
  constructor(
    private readonly bilties: BiltiesService,
    private readonly exceptions: ExceptionsService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('mode') mode?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('fy') fy?: string,
  ): Promise<BiltyListItem[]> {
    return this.bilties.list(
      user.tenantId,
      {
        search,
        status: SHIPMENT_STATUSES.includes(status as ShipmentStatus)
          ? (status as ShipmentStatus)
          : undefined,
        mode: TRANSPORT_MODES.includes(mode as TransportMode) ? (mode as TransportMode) : undefined,
        from: from && DATE.test(from) ? from : undefined,
        to: to && DATE.test(to) ? to : undefined,
        fy: fy && /^\d{2}-\d{2}$/.test(fy) ? fy : undefined,
      },
      user.branchIds,
    );
  }

  /** Quick bilty: the consignor's last booking, by mobile or GSTIN (in the body, not the URL). */
  @Post('quick-lookup')
  @HttpCode(200)
  @Can('bilties:EDIT')
  quickLookup(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(quickLookupSchema)) body: QuickLookupInput,
  ): Promise<QuickLookupDto> {
    return this.bilties.quickLookup(user, body.q);
  }

  /** Stuck bilties by kind, with counts for every kind (decision 0054). Before ':id'. */
  @Get('exceptions')
  listExceptions(
    @CurrentUser() user: CurrentUserContext,
    @Query('kind') kind?: string,
  ): Promise<ExceptionsDto> {
    return this.exceptions.list(
      user,
      EXCEPTION_KINDS.includes(kind as ExceptionKind) ? (kind as ExceptionKind) : 'DELIVERY_FAILED',
    );
  }

  @Get(':id/exception-actions')
  exceptionActions(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ExceptionAction[]> {
    return this.exceptions.actionsFor(user, id);
  }

  /** Hold, resume, return, or mark damaged or lost (decision 0054). */
  @Post(':id/exception')
  @HttpCode(200)
  @Can('bilties:EDIT')
  act(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(exceptionActionSchema)) body: ExceptionActionInput,
  ): Promise<{ status: string; debitNote: string | null }> {
    return this.exceptions.act(user, id, body);
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BiltyDto> {
    return this.bilties.get(user.tenantId, id, user.branchIds);
  }

  @Post()
  @Can('bilties:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(biltyInputSchema)) body: BiltyInput,
  ): Promise<BiltyDto> {
    return this.bilties.create(user, body);
  }

  @Put(':id')
  @Can('bilties:EDIT')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(biltyInputSchema)) body: BiltyInput,
  ): Promise<BiltyDto> {
    return this.bilties.update(user, id, body);
  }

  @Post(':id/cancel')
  @Can('bilties:FULL')
  cancel(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(biltyCancelSchema)) body: { reason: string },
  ): Promise<BiltyDto> {
    return this.bilties.cancel(user, id, body.reason);
  }
}
