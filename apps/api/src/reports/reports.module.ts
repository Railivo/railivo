import { Module } from '@nestjs/common';
import { RemittancesService } from '../delivery/remittances.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { SavedReportsController } from './saved-reports.controller';
import { SavedReportsService } from './saved-reports.service';

/** Reports and exports (docs/PLAN.md section 9c), and saved reports (9d, 3F-4a). */
@Module({
  controllers: [ReportsController, SavedReportsController],
  providers: [ReportsService, RemittancesService, SavedReportsService],
})
export class ReportsModule {}
