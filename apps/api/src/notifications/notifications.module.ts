import { Global, Module } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

/** Customer notifications; global so every step that moves a bilty can queue its messages. */
@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, SettingsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
