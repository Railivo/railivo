import { Module } from '@nestjs/common';
import { PartiesController } from '../parties/parties.controller';
import { PartiesService } from '../parties/parties.service';
import { SettingsController } from '../settings/settings.controller';
import { SettingsService } from '../settings/settings.service';
import { AgentLoadsController, LoadsController } from '../shipments/loads.controller';
import { LoadsService } from '../shipments/loads.service';
import { ShipmentEventsService } from '../shipments/shipment-events.service';
import { TrackingController } from '../shipments/tracking.controller';
import { BiltiesController } from './bilties.controller';
import { BiltiesService } from './bilties.service';

/**
 * Settings, parties, bilties, loads and tracking (docs/PLAN.md sections 5.5, 5.8 and 9a).
 * One module because they share settings and the status-change service.
 */
@Module({
  controllers: [
    SettingsController,
    PartiesController,
    BiltiesController,
    LoadsController,
    AgentLoadsController,
    TrackingController,
  ],
  providers: [SettingsService, PartiesService, BiltiesService, LoadsService, ShipmentEventsService],
})
export class BiltiesModule {}
