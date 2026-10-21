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
  type StickerSettings,
  stickerSettingsSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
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

  @Get('settings/stickers')
  @Can('bilties:VIEW', 'settings:VIEW')
  getStickers(@CurrentUser() user: CurrentUserContext): Promise<StickerSettings> {
    return this.settings.getStickers(user.tenantId);
  }

  @Put('settings/stickers')
  @Can('settings:EDIT')
  updateStickers(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(stickerSettingsSchema)) body: StickerSettings,
  ): Promise<StickerSettings> {
    return this.settings.updateStickers(user, body);
  }

  @Put('settings/company')
  @Can('settings:EDIT')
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
  @Can('settings:EDIT')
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
  @Can('settings:EDIT')
  createChargeType(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(chargeTypeInputSchema)) body: ChargeTypeInput,
  ): Promise<ChargeTypeDto> {
    return this.settings.createChargeType(user, body);
  }

  @Put('settings/charge-types/:id')
  @Can('settings:EDIT')
  updateChargeType(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(chargeTypeInputSchema)) body: ChargeTypeInput,
  ): Promise<ChargeTypeDto> {
    return this.settings.updateChargeType(user, id, body);
  }

  @Get('branches')
  listBranches(@CurrentUser() user: CurrentUserContext): Promise<BranchDto[]> {
    return this.settings.listBranches(user.tenantId, user.branchIds);
  }

  @Get('branches/:id')
  getBranch(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BranchDto> {
    return this.settings.getBranch(user.tenantId, id);
  }

  @Post('branches')
  @Can('settings:EDIT')
  createBranch(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(branchInputSchema)) body: BranchInput,
  ): Promise<BranchDto> {
    return this.settings.createBranch(user, body);
  }

  @Put('branches/:id')
  @Can('settings:EDIT')
  updateBranch(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(branchInputSchema)) body: BranchInput,
  ): Promise<BranchDto> {
    return this.settings.updateBranch(user, id, body);
  }
}
