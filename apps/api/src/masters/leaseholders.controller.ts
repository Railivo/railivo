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
  type LeaseCalendarDto,
  type LeaseDto,
  type LeaseholderDto,
  type LeaseholderInput,
  type LeaseInput,
  leaseholderInputSchema,
  leaseInputSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { LeaseholdersService } from './leaseholders.service';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

@Controller()
@Roles(...ADMIN_PANEL_ROLES)
@Can('masters:VIEW', 'loads:EDIT')
export class LeaseholdersController {
  constructor(private readonly leaseholders: LeaseholdersService) {}

  @Get('leaseholders')
  list(@CurrentUser() user: CurrentUserContext): Promise<LeaseholderDto[]> {
    return this.leaseholders.list(user.tenantId);
  }

  /** Lease space by day: booked weight against each lease's capacity (decision 0032). */
  @Get('leases/calendar')
  @Can('loads:VIEW')
  calendar(
    @CurrentUser() user: CurrentUserContext,
    @Query('from') from?: string,
    @Query('days') days?: string,
  ): Promise<LeaseCalendarDto> {
    const n = Number(days);
    return this.leaseholders.calendar(
      user,
      from && DATE.test(from) ? from : today(),
      Number.isInteger(n) && n >= 1 && n <= 31 ? n : 14,
    );
  }

  @Get('leaseholders/:id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<LeaseholderDto> {
    return this.leaseholders.get(user.tenantId, id);
  }

  @Post('leaseholders')
  @Can('masters:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(leaseholderInputSchema)) body: LeaseholderInput,
  ): Promise<LeaseholderDto> {
    return this.leaseholders.create(user, body);
  }

  @Put('leaseholders/:id')
  @Can('masters:EDIT')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(leaseholderInputSchema)) body: LeaseholderInput,
  ): Promise<LeaseholderDto> {
    return this.leaseholders.update(user, id, body);
  }

  @Post('leases')
  @Can('masters:EDIT')
  createLease(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(leaseInputSchema)) body: LeaseInput,
  ): Promise<LeaseDto> {
    return this.leaseholders.createLease(user, body);
  }

  @Put('leases/:id')
  @Can('masters:EDIT')
  updateLease(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(leaseInputSchema)) body: LeaseInput,
  ): Promise<LeaseDto> {
    return this.leaseholders.updateLease(user, id, body);
  }

  @Delete('leases/:id')
  @Can('masters:FULL')
  @HttpCode(204)
  async deleteLease(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.leaseholders.deleteLease(user, id);
  }
}
