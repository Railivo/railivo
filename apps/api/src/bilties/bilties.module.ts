import { Module } from '@nestjs/common';
import { AgentDeliveriesController, DeliveriesController } from '../delivery/deliveries.controller';
import { DeliveriesService } from '../delivery/deliveries.service';
import { RemittancesService } from '../delivery/remittances.service';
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
 * Settings, parties, bilties, loads, tracking, delivery and To Pay (docs/PLAN.md 5.5–5.8, 9a).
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
    DeliveriesController,
    AgentDeliveriesController,
  ],
  providers: [
    SettingsService,
    PartiesService,
    BiltiesService,
    LoadsService,
    ShipmentEventsService,
    DeliveriesService,
    RemittancesService,
  ],
})
export class BiltiesModule {}
