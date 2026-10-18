import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  type BranchDto,
  type BranchInput,
  branchInputSchema,
  type ChargeTypeDto,
  type ChargeTypeInput,
  type CompanyProfileDto,
  type CompanyProfileInput,
  chargeTypeInputSchema,
  companyProfileSchema,
  type ModeSettingDto,
  type ModeSettingInput,
  modeSettingInputSchema,
  SETTINGS_EDITOR_ROLES,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { SettingsService } from './settings.service';

/** Everyone in the admin panel can read settings (bilties need them); admins change them. */
@Controller()
@Roles(...ADMIN_PANEL_ROLES)
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('settings/company')
  getProfile(@CurrentUser() user: CurrentUserContext): Promise<CompanyProfileDto> {
    return this.settings.getProfile(user.tenantId);
  }

  @Put('settings/company')
  @Roles(...SETTINGS_EDITOR_ROLES)
  updateProfile(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(companyProfileSchema)) body: CompanyProfileInput,
  ): Promise<CompanyProfileDto> {
    return this.settings.updateProfile(user, body);
  }

  @Get('settings/modes')
  listModes(@CurrentUser() user: CurrentUserContext): Promise<ModeSettingDto[]> {
    return this.settings.listModes(user.tenantId);
  }

  @Put('settings/modes')
  @Roles(...SETTINGS_EDITOR_ROLES)
  updateMode(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(modeSettingInputSchema)) body: ModeSettingInput,
  ): Promise<ModeSettingDto> {
    return this.settings.updateMode(user, body);
  }

  @Get('settings/charge-types')
  listChargeTypes(@CurrentUser() user: CurrentUserContext): Promise<ChargeTypeDto[]> {
    return this.settings.listChargeTypes(user.tenantId);
  }

  @Post('settings/charge-types')
  @Roles(...SETTINGS_EDITOR_ROLES)
  createChargeType(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(chargeTypeInputSchema)) body: ChargeTypeInput,
  ): Promise<ChargeTypeDto> {
    return this.settings.createChargeType(user, body);
  }

  @Put('settings/charge-types/:id')
  @Roles(...SETTINGS_EDITOR_ROLES)
  updateChargeType(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(chargeTypeInputSchema)) body: ChargeTypeInput,
  ): Promise<ChargeTypeDto> {
    return this.settings.updateChargeType(user, id, body);
  }

  @Get('branches')
  listBranches(@CurrentUser() user: CurrentUserContext): Promise<BranchDto[]> {
    return this.settings.listBranches(user.tenantId);
  }

  @Get('branches/:id')
  getBranch(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BranchDto> {
    return this.settings.getBranch(user.tenantId, id);
  }

  @Post('branches')
  @Roles(...SETTINGS_EDITOR_ROLES)
  createBranch(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(branchInputSchema)) body: BranchInput,
  ): Promise<BranchDto> {
    return this.settings.createBranch(user, body);
  }

  @Put('branches/:id')
  @Roles(...SETTINGS_EDITOR_ROLES)
  updateBranch(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(branchInputSchema)) body: BranchInput,
  ): Promise<BranchDto> {
    return this.settings.updateBranch(user, id, body);
  }
}
