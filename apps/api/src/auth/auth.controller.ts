import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  type AuthUser,
  type ChangePasswordInput,
  changePasswordSchema,
  type LoginInput,
  type LoginResponse,
  type LoginResult,
  loginSchema,
  type RefreshInput,
  refreshSchema,
  type TwoStepCodeInput,
  type TwoStepDisableInput,
  type TwoStepEnabledDto,
  type TwoStepLoginInput,
  type TwoStepSetupDto,
  type TwoStepStatus,
  twoStepCodeSchema,
  twoStepDisableSchema,
  twoStepLoginSchema,
} from '@railivo/shared';
import { ReqMeta, type RequestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AuthService } from './auth.service';
import type { CurrentUserContext } from './auth.types';
import { CurrentUser, Public, TwoStepSetupAllowed } from './decorators';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<LoginResult> {
    return this.auth.login(body, meta);
  }

  /** The second step of signing in, with a code from the app or a recovery code. */
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('login/two-step')
  @HttpCode(200)
  loginTwoStep(
    @Body(new ZodValidationPipe(twoStepLoginSchema)) body: TwoStepLoginInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<LoginResponse> {
    return this.auth.loginTwoStep(body, meta);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  refresh(
    @Body(new ZodValidationPipe(refreshSchema)) body: RefreshInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<LoginResponse> {
    return this.auth.refresh(body.refreshToken, meta);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Body(new ZodValidationPipe(refreshSchema)) body: RefreshInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.auth.logout(body.refreshToken, meta);
  }

  @Get('me')
  @TwoStepSetupAllowed()
  me(@CurrentUser() user: CurrentUserContext): Promise<AuthUser> {
    return this.auth.me(user.userId);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @TwoStepSetupAllowed()
  @Post('change-password')
  @HttpCode(200)
  changePassword(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<LoginResponse> {
    return this.auth.changePassword(user.userId, body, meta);
  }

  /* ----- Two-step sign-in, for oneself (decision 0027) ----- */

  @Get('two-step')
  @TwoStepSetupAllowed()
  twoStepStatus(@CurrentUser() user: CurrentUserContext): Promise<TwoStepStatus> {
    return this.auth.twoStepStatus(user.userId);
  }

  @Post('two-step/setup')
  @TwoStepSetupAllowed()
  @HttpCode(200)
  beginTwoStep(@CurrentUser() user: CurrentUserContext): Promise<TwoStepSetupDto> {
    return this.auth.beginTwoStep(user.userId);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('two-step/enable')
  @TwoStepSetupAllowed()
  @HttpCode(200)
  enableTwoStep(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(twoStepCodeSchema)) body: TwoStepCodeInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TwoStepEnabledDto> {
    return this.auth.enableTwoStep(user.userId, body.code, meta);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('two-step/disable')
  @HttpCode(204)
  async disableTwoStep(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(twoStepDisableSchema)) body: TwoStepDisableInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.auth.disableTwoStep(user.userId, body, meta);
  }
}
