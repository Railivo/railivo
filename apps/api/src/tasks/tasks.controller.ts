import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  type DashboardData,
  type TaskDto,
  type TaskInput,
  type TaskRuleDto,
  type TaskRuleInput,
  taskInputSchema,
  taskRuleInputSchema,
} from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { DashboardService } from './dashboard.service';
import { TasksService } from './tasks.service';

/** Office tasks, task rules and the dashboard (docs/PLAN.md 9c, 9d). */
@Controller()
@Roles(...ADMIN_PANEL_ROLES)
export class TasksController {
  constructor(
    private readonly tasks: TasksService,
    private readonly dashboard: DashboardService,
  ) {}

  @Get('dashboard')
  getDashboard(@CurrentUser() user: CurrentUserContext): Promise<DashboardData> {
    return this.dashboard.get(user);
  }

  @Get('office-tasks')
  @Can('tasks:VIEW')
  list(@CurrentUser() user: CurrentUserContext, @Query('view') view?: string): Promise<TaskDto[]> {
    return this.tasks.list(user, view === 'all' || view === 'done' ? view : 'mine');
  }

  @Get('office-tasks/assignees')
  @Can('tasks:EDIT')
  assignees(@CurrentUser() user: CurrentUserContext) {
    return this.tasks.assignees(user.tenantId);
  }

  @Post('office-tasks')
  @Can('tasks:EDIT')
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(taskInputSchema)) body: TaskInput,
  ): Promise<TaskDto> {
    return this.tasks.create(user, body);
  }

  @Put('office-tasks/:id')
  @Can('tasks:EDIT')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(taskInputSchema)) body: TaskInput,
  ): Promise<TaskDto> {
    return this.tasks.update(user, id, body);
  }

  @Post('office-tasks/:id/done')
  @Can('tasks:VIEW')
  @HttpCode(200)
  complete(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TaskDto> {
    return this.tasks.complete(user, id);
  }

  @Post('office-tasks/:id/cancel')
  @Can('tasks:EDIT')
  @HttpCode(204)
  async cancel(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.tasks.cancel(user, id);
  }

  @Get('task-rules')
  @Can('tasks:FULL')
  rules(@CurrentUser() user: CurrentUserContext): Promise<TaskRuleDto[]> {
    return this.tasks.listRules(user.tenantId);
  }

  @Post('task-rules')
  @Can('tasks:FULL')
  createRule(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(taskRuleInputSchema)) body: TaskRuleInput,
  ): Promise<TaskRuleDto> {
    return this.tasks.createRule(user, body);
  }

  @Put('task-rules/:id')
  @Can('tasks:FULL')
  updateRule(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(taskRuleInputSchema)) body: TaskRuleInput,
  ): Promise<TaskRuleDto> {
    return this.tasks.updateRule(user, id, body);
  }

  @Delete('task-rules/:id')
  @Can('tasks:FULL')
  @HttpCode(204)
  async deleteRule(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.tasks.deleteRule(user, id);
  }
}
