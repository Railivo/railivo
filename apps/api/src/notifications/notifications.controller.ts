import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  type NotificationMessageDto,
  type NotificationSettingsDto,
  type NotificationSettingsInput,
  notificationSettingsSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Feature } from '../platform/feature.guard';
import { NotificationsService } from './notifications.service';

/** Settings → Notifications and the message log on a bilty (docs/PLAN.md 5.9). */
@Controller()
@Roles(...ADMIN_PANEL_ROLES)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('settings/notifications')
  @Can('settings:VIEW')
  getSettings(@CurrentUser() user: CurrentUserContext): Promise<NotificationSettingsDto> {
    return this.notifications.getSettings(user.tenantId);
  }

  @Feature('notifications')
  @Put('settings/notifications')
  @Can('settings:EDIT')
  updateSettings(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(notificationSettingsSchema)) body: NotificationSettingsInput,
  ): Promise<NotificationSettingsDto> {
    return this.notifications.updateSettings(user, body);
  }

  @Get('bilties/:id/messages')
  @Can('bilties:VIEW')
  messages(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<NotificationMessageDto[]> {
    return this.notifications.forBilty(user, id);
  }
}
