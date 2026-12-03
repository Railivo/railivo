import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  can,
  type ReportQuery,
  type ReportResult,
  type SavedReportDto,
  type SavedReportInput,
  savedReportInputSchema,
} from '@railivo/shared';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Feature } from '../platform/feature.guard';
import { PrismaService } from '../prisma/prisma.service';
import { sendReportFile } from './reports.controller';
import { SavedReportsService } from './saved-reports.service';

/** A report's filters from the query string, without the file format. */
function overrides(query: Record<string, string | undefined>): ReportQuery {
  const keys = [
    'from',
    'to',
    'branchId',
    'mode',
    'stationId',
    'partyId',
    'agentId',
    'groupBy',
    'side',
  ];
  return Object.fromEntries(
    keys.filter((k) => typeof query[k] === 'string' && query[k]).map((k) => [k, query[k]]),
  ) as ReportQuery;
}

/** Saved reports (docs/PLAN.md 9d, 3F-4a). Exporting needs reports:FULL, like every report. */
@Controller('saved-reports')
@Roles(...ADMIN_PANEL_ROLES)
@Can('reports:VIEW')
export class SavedReportsController {
  constructor(
    private readonly saved: SavedReportsService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: CurrentUserContext,
    @Query('reportKey') reportKey?: string,
  ): Promise<SavedReportDto[]> {
    return this.saved.list(user, reportKey || undefined);
  }

  @Get(':id')
  get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SavedReportDto> {
    return this.saved.get(user, id);
  }

  @Feature('customisation')
  @Post()
  create(
    @CurrentUser() user: CurrentUserContext,
    @Body(new ZodValidationPipe(savedReportInputSchema)) body: SavedReportInput,
  ): Promise<SavedReportDto> {
    return this.saved.save(user, null, body);
  }

  @Feature('customisation')
  @Put(':id')
  update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(savedReportInputSchema)) body: SavedReportInput,
  ): Promise<SavedReportDto> {
    return this.saved.save(user, id, body);
  }

  @Feature('customisation')
  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.saved.remove(user, id);
  }

  @Get(':id/run')
  async run(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: Record<string, string | undefined>,
  ): Promise<{ saved: SavedReportDto; query: ReportQuery; result: ReportResult }> {
    return this.saved.run(user, id, overrides(query));
  }

  @Get(':id/export')
  async export(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: Record<string, string | undefined>,
    @Res() res: Response,
  ): Promise<void> {
    if (!can(user.permissions, 'reports', 'FULL')) {
      throw new ForbiddenException('Exporting reports needs full access to reports');
    }
    const { query: used, result } = await this.saved.run(user, id, overrides(query));
    await sendReportFile(
      { prisma: this.prisma, audit: this.audit },
      user,
      res,
      result,
      { ...used, format: query.format },
      { entityType: 'SavedReport', entityId: id },
    );
  }
}
