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
  type AgreedRateDto,
  type QuotationDto,
  type QuotationInput,
  type QuotationListItem,
  quotationInputSchema,
  quotationStatusSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { QuotationsService } from './quotations.service';

/** Quotations: who can book bilties can quote. */
@Controller('quotations')
@Roles(...ADMIN_PANEL_ROLES)
@Can('bilties:VIEW')
export class QuotationsController {
  constructor(private readonly quotations: QuotationsService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('fy') fy?: string,
    @Query('partyId') partyId?: string,
  ): Promise<QuotationListItem[]> {
    return this.quotations.list(user, {
      fy: fy && /^\d{2}-\d{2}$/.test(fy) ? fy : undefined,
      partyId: partyId && /^[0-9a-f-]{36}$/i.test(partyId) ? partyId : undefined,
    });
  }

  /**
   * The customer's agreed rate for a route, if an accepted quotation covers it on that date.
   * Declared before ':id' so the path is not read as an id.
   */
  @Get('agreed-rate')
  @Can('bilties:EDIT')
  agreedRate(
    @CurrentUser() user: CurrentUserContext,
    @Query() q: Record<string, string | undefined>,
  ): Promise<{ rate: AgreedRateDto | null }> {
    const id = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
    const partyId = id(q.partyId);
    const date = q.date && /^\d{4}-\d{2}-\d{2}$/.test(q.date) ? q.date : null;
    if (!partyId || !date || !q.mode) return Promise.resolve({ rate: null });
    // Wrapped, so "none" is a value rather than an empty response.
    return this.quotations
      .agreedRate(user, {
        partyId,
        mode: q.mode,
        date,
        originStationId: id(q.originStationId),
        destinationStationId: id(q.destinationStationId),
        originCity: (q.originCity ?? '').trim(),
        destinationCity: (q.destinationCity ?? '').trim(),
      })
      .then((rate) => ({ rate }));
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<QuotationDto> {
    return this.quotations.get(user.tenantId, id, user.branchIds);
  }

  @Post()
  @Can('bilties:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(quotationInputSchema)) body: QuotationInput,
  ): Promise<QuotationDto> {
    return this.quotations.create(user, body);
  }

  @Put(':id')
  @Can('bilties:EDIT')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(quotationInputSchema)) body: QuotationInput,
  ): Promise<QuotationDto> {
    return this.quotations.update(user, id, body);
  }

  @Post(':id/status')
  @Can('bilties:EDIT')
  @HttpCode(200)
  status(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(quotationStatusSchema)) body: {
      status: 'SENT' | 'ACCEPTED' | 'DECLINED';
    },
  ): Promise<QuotationDto> {
    return this.quotations.setStatus(user, id, body.status);
  }
}
