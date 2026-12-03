import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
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
  type FormLayoutsDto,
  type FormLayoutsInput,
  formLayoutsSchema,
  LOGO_KINDS,
  LOGO_MAX_BYTES,
  type LogoKind,
  type ModeSettingDto,
  type ModeSettingInput,
  modeSettingInputSchema,
  type PrintLayoutsDto,
  type PrintLayoutsInput,
  printLayoutsSchema,
  type StickerSettings,
  stickerSettingsSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Feature } from '../platform/feature.guard';
import { SettingsService } from './settings.service';

/** The logo or the letterhead; anything else is refused. */
function logoKind(kind: string): LogoKind {
  if (!LOGO_KINDS.includes(kind as LogoKind)) throw new NotFoundException();
  return kind as LogoKind;
}

/** Everyone in the admin panel can read settings (bilties need them); admins change them. */
@Controller()
@Roles(...ADMIN_PANEL_ROLES)
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('settings/company')
  getProfile(@CurrentUser() user: CurrentUserContext): Promise<CompanyProfileDto> {
    return this.settings.getProfile(user.tenantId);
  }

  @Post('settings/:kind/upload')
  @Can('settings:EDIT')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: LOGO_MAX_BYTES, files: 1 } }))
  setLogo(
    @CurrentUser() user: CurrentUserContext,
    @Param('kind') kind: string,
    @UploadedFile() file: { buffer: Buffer; size: number } | undefined,
  ): Promise<CompanyProfileDto> {
    return this.settings.setLogo(user, logoKind(kind), file);
  }

  @Post('settings/:kind/remove')
  @Can('settings:EDIT')
  @HttpCode(200)
  clearLogo(
    @CurrentUser() user: CurrentUserContext,
    @Param('kind') kind: string,
  ): Promise<CompanyProfileDto> {
    return this.settings.clearLogo(user, logoKind(kind));
  }

  /** The bilty form reads these, so anyone who books or views bilties may read them. */
  @Get('settings/form-layouts')
  @Can('bilties:VIEW', 'settings:VIEW')
  getFormLayouts(@CurrentUser() user: CurrentUserContext): Promise<FormLayoutsDto> {
    return this.settings.getFormLayouts(user.tenantId);
  }

  @Feature('customisation')
  @Put('settings/form-layouts')
  @Can('settings:EDIT')
  updateFormLayouts(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(formLayoutsSchema)) body: FormLayoutsInput,
  ): Promise<FormLayoutsDto> {
    return this.settings.updateFormLayouts(user, body);
  }

  /** Every print reads these, so anyone who prints bilties or loads may read them. */
  @Get('settings/print-layouts')
  @Can('bilties:VIEW', 'loads:VIEW', 'settings:VIEW')
  getPrintLayouts(@CurrentUser() user: CurrentUserContext): Promise<PrintLayoutsDto> {
    return this.settings.getPrintLayouts(user.tenantId);
  }

  @Feature('customisation')
  @Put('settings/print-layouts')
  @Can('settings:EDIT')
  updatePrintLayouts(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(printLayoutsSchema)) body: PrintLayoutsInput,
  ): Promise<PrintLayoutsDto> {
    return this.settings.updatePrintLayouts(user, body);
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
