import { Module } from '@nestjs/common';
import { RemittancesService } from '../delivery/remittances.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

/** Reports and exports (docs/PLAN.md section 9c). */
@Module({
  controllers: [ReportsController],
  providers: [ReportsService, RemittancesService],
})
export class ReportsModule {}
