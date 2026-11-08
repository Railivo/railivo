import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ADMIN_PANEL_ROLES, type SecuritySettings, securitySettingsSchema } from '@railivo/shared';
import { ReqMeta, type RequestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AuthService } from './auth.service';
import type { CurrentUserContext } from './auth.types';
import { Can, CurrentUser, Roles } from './decorators';

/** Two-step sign-in for the company (decision 0027): the requirement, and resets. */
@Controller()
@Roles(...ADMIN_PANEL_ROLES)
export class SecurityController {
  constructor(private readonly auth: AuthService) {}

  @Get('settings/security')
  @Can('users:VIEW')
  settings(@CurrentUser() user: CurrentUserContext): Promise<SecuritySettings> {
    return this.auth.securitySettings(user.tenantId);
  }

  @Put('settings/security')
  @Can('users:FULL')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(securitySettingsSchema)) body: SecuritySettings,
    @ReqMeta() meta: RequestMeta,
  ): Promise<SecuritySettings> {
    return this.auth.updateSecuritySettings(user, body, meta);
  }

  /** For someone who lost their phone and recovery codes; they set it up again at next sign-in. */
  @Post('users/:id/two-step/reset')
  @Can('users:FULL')
  @HttpCode(204)
  async reset(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.auth.resetTwoStep(user, id, meta);
  }
}
