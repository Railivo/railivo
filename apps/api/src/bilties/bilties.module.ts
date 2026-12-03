import { Module } from '@nestjs/common';
import { ClaimsController, PortalClaimsController } from '../claims/claims.controller';
import { ClaimsService } from '../claims/claims.service';
import {
  AgentCommissionsController,
  CommissionPayoutsController,
  CommissionsController,
} from '../commissions/commissions.controller';
import { CommissionsService } from '../commissions/commissions.service';
import { AgentDeliveriesController, DeliveriesController } from '../delivery/deliveries.controller';
import { DeliveriesService } from '../delivery/deliveries.service';
import { RemittancesService } from '../delivery/remittances.service';
import { AgentHubController, HubsController } from '../hubs/hubs.controller';
import { HubsService } from '../hubs/hubs.service';
import {
  AgentLoadingChargesController,
  LoadingChargesController,
} from '../hubs/loading-charges.controller';
import { LoadingChargesService } from '../hubs/loading-charges.service';
import { InvoicesController } from '../invoices/invoices.controller';
import { InvoicesService } from '../invoices/invoices.service';
import { NotesController } from '../invoices/notes.controller';
import { NotesService } from '../invoices/notes.service';
import { PartiesController } from '../parties/parties.controller';
import { PartiesService } from '../parties/parties.service';
import { PhotosModule } from '../photos/photos.module';
import { LeaseholderAreaService } from '../portal/leaseholder-area.service';
import {
  LeaseholderAreaController,
  PortalController,
  PortalUsersController,
} from '../portal/portal.controller';
import { PortalService } from '../portal/portal.service';
import { QuotationsController } from '../quotations/quotations.controller';
import { QuotationsService } from '../quotations/quotations.service';
import { AgentWorkController } from '../requirements/agent-work.controller';
import { PublicBookingController } from '../requirements/public-booking.controller';
import { RequirementsController } from '../requirements/requirements.controller';
import { RequirementsService } from '../requirements/requirements.service';
import { SettingsController } from '../settings/settings.controller';
import { SettingsService } from '../settings/settings.service';
import { PublicShareController, ShareLinksController } from '../share/share.controller';
import { ShareService } from '../share/share.service';
import { AgentLoadsController, LoadsController } from '../shipments/loads.controller';
import { LoadsService } from '../shipments/loads.service';
import { ShipmentEventsService } from '../shipments/shipment-events.service';
import { TrackingController } from '../shipments/tracking.controller';
import {
  AgentWalletController,
  BiltyWalletController,
  InvoiceWalletController,
  PortalWalletController,
  WalletsController,
} from '../wallets/wallets.controller';
import { WalletsService } from '../wallets/wallets.service';
import {
  BiltyStepsController,
  WorkflowChecklistsController,
  WorkflowController,
} from '../workflow/workflow.controller';
import { WorkflowService } from '../workflow/workflow.service';
import { ApprovalsController } from './approvals.controller';
import { ApprovalsService } from './approvals.service';
import { BiltiesController } from './bilties.controller';
import { BiltiesService } from './bilties.service';
import { ExceptionsService } from './exceptions.service';

/**
 * Settings, parties, bilties, loads, hubs, tracking, delivery and To Pay (docs/PLAN.md 5.5–5.8, 9a).
 * One module because they share settings and the status-change service.
 */
@Module({
  imports: [PhotosModule],
  controllers: [
    ApprovalsController,
    WorkflowController,
    WorkflowChecklistsController,
    BiltyStepsController,
    SettingsController,
    PartiesController,
    BiltiesController,
    LoadsController,
    AgentLoadsController,
    TrackingController,
    DeliveriesController,
    AgentDeliveriesController,
    HubsController,
    AgentHubController,
    LoadingChargesController,
    AgentLoadingChargesController,
    ShareLinksController,
    PublicShareController,
    InvoicesController,
    NotesController,
    QuotationsController,
    RequirementsController,
    PublicBookingController,
    AgentWorkController,
    PortalController,
    PortalUsersController,
    LeaseholderAreaController,
    ClaimsController,
    PortalClaimsController,
    WalletsController,
    BiltyWalletController,
    InvoiceWalletController,
    PortalWalletController,
    AgentWalletController,
    CommissionsController,
    AgentCommissionsController,
    CommissionPayoutsController,
  ],
  providers: [
    ApprovalsService,
    RequirementsService,
    PortalService,
    LeaseholderAreaService,
    SettingsService,
    WorkflowService,
    PartiesService,
    BiltiesService,
    LoadsService,
    ShipmentEventsService,
    DeliveriesService,
    RemittancesService,
    HubsService,
    LoadingChargesService,
    ShareService,
    InvoicesService,
    NotesService,
    QuotationsService,
    ClaimsService,
    WalletsService,
    CommissionsService,
    ExceptionsService,
  ],
})
export class BiltiesModule {}
