import { Controller, ForbiddenException, Get, Param, Query, Res } from '@nestjs/common';
import {
  ADMIN_PANEL_ROLES,
  can,
  type ReportDefinition,
  type ReportQuery,
  type ReportResult,
} from '@railivo/shared';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { fileName, toCsv, toXlsx } from './export';
import { ReportsService } from './reports.service';

/**
 * Reports (docs/PLAN.md 9c). Each report checks its own permission; exporting also needs
 * reports:FULL. Every export is audited, since it takes data out of Railivo.
 */
@Controller('reports')
@Roles(...ADMIN_PANEL_ROLES)
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  list(@CurrentUser() user: CurrentUserContext): ReportDefinition[] {
    return this.reports.catalogue(user);
  }

  @Get(':key')
  run(
    @CurrentUser() user: CurrentUserContext,
    @Param('key') key: string,
    @Query() query: ReportQuery,
  ): Promise<ReportResult> {
    return this.reports.run(user, key, query);
  }

  @Get(':key/export')
  async export(
    @CurrentUser() user: CurrentUserContext,
    @Param('key') key: string,
    @Query() query: ReportQuery & { format?: string },
    @Res() res: Response,
  ): Promise<void> {
    if (!can(user.permissions, 'reports', 'FULL')) {
      throw new ForbiddenException('Exporting reports needs full access to reports');
    }
    const result = await this.reports.run(user, key, query);
    await sendReportFile({ prisma: this.prisma, audit: this.audit }, user, res, result, query, {
      entityType: 'Report',
      entityId: key,
    });
  }
}

/** Sends a report as an Excel or CSV file, after auditing the export. */
export async function sendReportFile(
  deps: { prisma: PrismaService; audit: AuditService },
  user: CurrentUserContext,
  res: Response,
  result: ReportResult,
  query: ReportQuery & { format?: string },
  entity: { entityType: string; entityId: string },
): Promise<void> {
  const format = query.format === 'csv' ? 'csv' : 'xlsx';
  const profile = await deps.prisma.companyProfile.findUnique({
    where: { tenantId: user.tenantId },
  });
  const range = result.subtitle.match(/\d{1,2} \w{3} \d{4}/g) ?? [];
  const name = fileName(
    result,
    query.from ?? range[0] ?? 'from',
    query.to ?? range[1] ?? 'to',
    format,
  );
  await deps.audit.record({
    tenantId: user.tenantId,
    actorUserId: user.userId,
    action: 'report.exported',
    ...entity,
    data: { format, subtitle: result.subtitle, rows: result.rows.length },
  });
  res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/[^\w.-]/g, '_')}"`);
  res.setHeader('Cache-Control', 'no-store');
  if (format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.send(toCsv(result));
    return;
  }
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.send(await toXlsx(result, profile?.brandName ?? profile?.legalName ?? 'Railivo'));
}
