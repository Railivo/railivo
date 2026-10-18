import { Module } from '@nestjs/common';
import { PartiesController } from '../parties/parties.controller';
import { PartiesService } from '../parties/parties.service';
import { SettingsController } from '../settings/settings.controller';
import { SettingsService } from '../settings/settings.service';
import { BiltiesController } from './bilties.controller';
import { BiltiesService } from './bilties.service';

/** Settings, branches, parties and bilties (docs/PLAN.md sections 5.8 and 9a). */
@Module({
  controllers: [SettingsController, PartiesController, BiltiesController],
  providers: [SettingsService, PartiesService, BiltiesService],
})
export class BiltiesModule {}
