import { Global, Module } from '@nestjs/common';
import { PlansService } from './plans.service';
import { BillingController, PlatformController } from './platform.controller';
import { PlatformSignupsController, PublicSignupController } from './signups.controller';
import { SignupsService } from './signups.service';
import { TenantBillingService } from './tenant-billing.service';

/** Plans and the companies using Railivo (decision 0072); plan limits are checked everywhere. */
@Global()
@Module({
  controllers: [
    PlatformController,
    BillingController,
    PublicSignupController,
    PlatformSignupsController,
  ],
  providers: [PlansService, TenantBillingService, SignupsService],
  exports: [PlansService, TenantBillingService],
})
export class PlatformModule {}
