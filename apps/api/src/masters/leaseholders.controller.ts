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
} from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  type LeaseDto,
  type LeaseholderDto,
  type LeaseholderInput,
  type LeaseInput,
  leaseholderInputSchema,
  leaseInputSchema,
  MASTER_EDITOR_ROLES,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { LeaseholdersService } from './leaseholders.service';

@Controller()
@Roles(...ADMIN_PANEL_ROLES)
export class LeaseholdersController {
  constructor(private readonly leaseholders: LeaseholdersService) {}

  @Get('leaseholders')
  list(@CurrentUser() user: CurrentUserContext): Promise<LeaseholderDto[]> {
    return this.leaseholders.list(user.tenantId);
  }

  @Get('leaseholders/:id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<LeaseholderDto> {
    return this.leaseholders.get(user.tenantId, id);
  }

  @Post('leaseholders')
  @Roles(...MASTER_EDITOR_ROLES)
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(leaseholderInputSchema)) body: LeaseholderInput,
  ): Promise<LeaseholderDto> {
    return this.leaseholders.create(user, body);
  }

  @Put('leaseholders/:id')
  @Roles(...MASTER_EDITOR_ROLES)
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(leaseholderInputSchema)) body: LeaseholderInput,
  ): Promise<LeaseholderDto> {
    return this.leaseholders.update(user, id, body);
  }

  @Post('leases')
  @Roles(...MASTER_EDITOR_ROLES)
  createLease(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(leaseInputSchema)) body: LeaseInput,
  ): Promise<LeaseDto> {
    return this.leaseholders.createLease(user, body);
  }

  @Put('leases/:id')
  @Roles(...MASTER_EDITOR_ROLES)
  updateLease(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(leaseInputSchema)) body: LeaseInput,
  ): Promise<LeaseDto> {
    return this.leaseholders.updateLease(user, id, body);
  }

  @Delete('leases/:id')
  @Roles(...MASTER_EDITOR_ROLES)
  @HttpCode(204)
  async deleteLease(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.leaseholders.deleteLease(user, id);
  }
}
