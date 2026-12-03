import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ADMIN_PANEL_ROLES,
  type PublicPlanDto,
  SIGNUP_STATUSES,
  type SignupApprovedDto,
  type SignupDto,
  type SignupInput,
  type SignupStatus,
  type SiteDto,
  signupSchema,
  walletEntryCancelSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Public, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PlansService } from './plans.service';
import { SignupsService } from './signups.service';

/** Signing up to use Railivo, from the website (decision 0074). */
@Controller('public')
export class PublicSignupController {
  constructor(
    private readonly signups: SignupsService,
    private readonly planService: PlansService,
  ) {}

  /** Which company a web address belongs to, so its own site shows its brand (decision 0076). */
  @Get('site')
  @Public()
  site(@Query('host') host?: string): Promise<SiteDto | null> {
    return host ? this.planService.siteFor(host.slice(0, 255)) : Promise.resolve(null);
  }

  @Get('plans')
  @Public()
  plans(): Promise<PublicPlanDto[]> {
    return this.signups.publicPlans();
  }

  @Post('signups')
  @Public()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  create(
    @Body(new ZodValidationPipe(signupSchema)) body: SignupInput,
  ): Promise<{ received: true }> {
    return this.signups.create(body);
  }
}

/** The platform looks at sign-up requests and approves or rejects them. */
@Controller('platform/signups')
@Roles(...ADMIN_PANEL_ROLES)
@Can('settings:EDIT')
export class PlatformSignupsController {
  constructor(private readonly signups: SignupsService) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('status') status?: string,
  ): Promise<SignupDto[]> {
    const s = SIGNUP_STATUSES.includes(status as SignupStatus)
      ? (status as SignupStatus)
      : undefined;
    return this.signups.list(user, s);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SignupApprovedDto> {
    return this.signups.approve(user, id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(walletEntryCancelSchema)) body: { reason: string },
  ): Promise<SignupDto> {
    return this.signups.reject(user, id, body.reason);
  }
}
