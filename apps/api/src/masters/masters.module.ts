import { Module } from '@nestjs/common';
import { RatesController } from '../rates/rates.controller';
import { RatesService } from '../rates/rates.service';
import { AgentsController } from './agents.controller';
import { AgentsService } from './agents.service';
import { LeaseholdersController } from './leaseholders.controller';
import { LeaseholdersService } from './leaseholders.service';
import { StationsController } from './stations.controller';
import { StationsService } from './stations.service';

/** Stations, agents, leaseholders, leases and rates (docs/PLAN.md sections 7–9). */
@Module({
  controllers: [StationsController, AgentsController, LeaseholdersController, RatesController],
  providers: [StationsService, AgentsService, LeaseholdersService, RatesService],
  exports: [RatesService],
})
export class MastersModule {}
