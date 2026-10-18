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
  RATE_EDITOR_ROLES,
  type RateDto,
  type RateImportInput,
  type RateImportPreview,
  type RateInput,
  type RateQuote,
  type RateQuoteQuery,
  rateImportSchema,
  rateInputSchema,
  rateQuoteQuerySchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { RatesService } from './rates.service';

@Controller('rates')
@Roles(...ADMIN_PANEL_ROLES)
export class RatesController {
  constructor(private readonly rates: RatesService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('originStationId', new ParseUUIDPipe({ optional: true })) originStationId?: string,
    @Query('destinationStationId', new ParseUUIDPipe({ optional: true }))
    destinationStationId?: string,
    @Query('search') search?: string,
  ): Promise<RateDto[]> {
    return this.rates.list(user.tenantId, { originStationId, destinationStationId, search });
  }

  /** e.g. GET /rates/quote?from=RJT&to=HWH&weightKg=12.5 */
  @Get('quote')
  quote(
    @CurrentUser() user: CurrentUserContext,
    @Query(new ZodValidationPipe(rateQuoteQuerySchema)) query: RateQuoteQuery,
  ): Promise<RateQuote> {
    return this.rates.quote(user.tenantId, query.from, query.to, query.weightKg);
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RateDto> {
    return this.rates.get(user.tenantId, id);
  }

  @Post()
  @Roles(...RATE_EDITOR_ROLES)
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(rateInputSchema)) body: RateInput,
  ): Promise<RateDto> {
    return this.rates.create(user, body);
  }

  @Put(':id')
  @Roles(...RATE_EDITOR_ROLES)
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(rateInputSchema)) body: RateInput,
  ): Promise<RateDto> {
    return this.rates.update(user, id, body);
  }

  @Post('import/preview')
  @Roles(...RATE_EDITOR_ROLES)
  @HttpCode(200)
  previewImport(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(rateImportSchema)) body: RateImportInput,
  ): Promise<RateImportPreview> {
    return this.rates.previewImport(user.tenantId, body.text);
  }

  @Post('import')
  @Roles(...RATE_EDITOR_ROLES)
  @HttpCode(200)
  applyImport(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(rateImportSchema)) body: RateImportInput,
  ): Promise<RateImportPreview> {
    return this.rates.applyImport(user, body.text);
  }
}
