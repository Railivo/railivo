import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  type AuthUser,
  type ChangePasswordInput,
  changePasswordSchema,
  type LoginInput,
  type LoginResponse,
  loginSchema,
  type RefreshInput,
  refreshSchema,
} from '@railivo/shared';
import { ReqMeta, type RequestMeta } from '../common/request-meta';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AuthService } from './auth.service';
import type { CurrentUserContext } from './auth.types';
import { CurrentUser, Public } from './decorators';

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
  ): Promise<LoginResponse> {
    return this.auth.login(body, meta);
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
  me(@CurrentUser() user: CurrentUserContext): Promise<AuthUser> {
    return this.auth.me(user.userId);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('change-password')
  @HttpCode(200)
  changePassword(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<LoginResponse> {
    return this.auth.changePassword(user.userId, body, meta);
  }
}
