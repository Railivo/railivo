import { Module } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';

/** Office tasks, task rules and the dashboard. */
@Module({
  controllers: [TasksController],
  providers: [TasksService, DashboardService],
})
export class TasksModule {}
