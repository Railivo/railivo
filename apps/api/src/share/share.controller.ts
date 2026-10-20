import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ADMIN_PANEL_ROLES,
  type PublicShareDto,
  SHARE_KINDS,
  type ShareKind,
  type ShareLinkDto,
  type ShareLinkInput,
  shareLinkInputSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Public, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ShareService } from './share.service';

/**
 * Share links from the office. Anyone who sees bilties or loads may share them; the service
 * checks the right one for each kind, within the user's branches.
 */
@Controller('share-links')
@Roles(...ADMIN_PANEL_ROLES)
@Can('bilties:VIEW', 'loads:VIEW')
export class ShareLinksController {
  constructor(private readonly share: ShareService) {}

  @Post()
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(shareLinkInputSchema)) body: ShareLinkInput,
  ): Promise<ShareLinkDto> {
    return this.share.create(user, body);
  }

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('kind') kind: string,
    @Query('id', ParseUUIDPipe) id: string,
  ): Promise<ShareLinkDto[]> {
    const k: ShareKind = SHARE_KINDS.includes(kind as ShareKind) ? (kind as ShareKind) : 'BILTY';
    return this.share.list(user, k, id);
  }

  @Post(':id/revoke')
  @HttpCode(200)
  revoke(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ShareLinkDto> {
    return this.share.revoke(user, id);
  }
}

/** Opening a shared link: no login, rate-limited. */
@Controller('public/share')
export class PublicShareController {
  constructor(private readonly share: ShareService) {}

  @Get(':token')
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  open(@Param('token') token: string): Promise<PublicShareDto> {
    return this.share.open(token);
  }
}
