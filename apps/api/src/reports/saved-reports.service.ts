import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  applyReportLayout,
  can,
  type ReportLayout,
  ReportLayoutError,
  type ReportQuery,
  type ReportResult,
  reportByKey,
  type SavedReportDto,
  type SavedReportFilters,
  type SavedReportInput,
  savedReportQuery,
} from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { indiaToday } from './report-context';
import { ReportsService } from './reports.service';

const include = { owner: { select: { name: true } } } as const;
type Row = Prisma.SavedReportGetPayload<{ include: typeof include }>;

/**
 * Saved reports (docs/PLAN.md 9d, 3F-4a): a catalogue report with the company's filters and
 * layout. Someone sees a saved report only if they can see its base report, and only their own
 * unless it is shared. Sharing, and changing someone else's shared report, needs reports:FULL.
 */
@Injectable()
export class SavedReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly reports: ReportsService,
  ) {}

  private visible(user: CurrentUserContext, row: { reportKey: string }) {
    const def = reportByKey(row.reportKey);
    return def ? can(user.permissions, def.permission[0], def.permission[1]) : false;
  }

  private toDto(user: CurrentUserContext, r: Row): SavedReportDto {
    return {
      id: r.id,
      name: r.name,
      description: r.description ?? undefined,
      reportKey: r.reportKey,
      reportTitle: reportByKey(r.reportKey)?.title ?? r.reportKey,
      filters: r.filters as SavedReportFilters,
      layout: r.layout as ReportLayout,
      isShared: r.isShared,
      ownerName: r.owner.name,
      mine: r.ownerId === user.userId,
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  async list(user: CurrentUserContext, reportKey?: string): Promise<SavedReportDto[]> {
    const rows = await this.prisma.savedReport.findMany({
      where: {
        tenantId: user.tenantId,
        ...(reportKey ? { reportKey } : {}),
        OR: [{ ownerId: user.userId }, { isShared: true }],
      },
      include,
      orderBy: { name: 'asc' },
    });
    return rows.filter((r) => this.visible(user, r)).map((r) => this.toDto(user, r));
  }

  private async find(user: CurrentUserContext, id: string): Promise<Row> {
    const row = await this.prisma.savedReport.findFirst({
      where: { id, tenantId: user.tenantId },
      include,
    });
    if (!row || (!row.isShared && row.ownerId !== user.userId) || !this.visible(user, row)) {
      throw new NotFoundException('Saved report not found');
    }
    return row;
  }

  async get(user: CurrentUserContext, id: string): Promise<SavedReportDto> {
    return this.toDto(user, await this.find(user, id));
  }

  private canManage(user: CurrentUserContext, row: Row) {
    return row.ownerId === user.userId || can(user.permissions, 'reports', 'FULL');
  }

  async save(
    user: CurrentUserContext,
    id: string | null,
    input: SavedReportInput,
  ): Promise<SavedReportDto> {
    const def = reportByKey(input.reportKey);
    if (!def) throw new BadRequestException('Unknown report');
    if (!can(user.permissions, def.permission[0], def.permission[1])) {
      throw new ForbiddenException("You don't have permission to see this report");
    }
    const before = id ? await this.find(user, id) : null;
    if (before && !this.canManage(user, before)) {
      throw new ForbiddenException(
        'Only its owner, or someone with full access to reports, can change it',
      );
    }
    if (input.isShared && !before?.isShared && !can(user.permissions, 'reports', 'FULL')) {
      throw new ForbiddenException('Sharing a report with everyone needs full access to reports');
    }
    const data = {
      name: input.name,
      description: input.description ?? null,
      reportKey: input.reportKey,
      filters: toJson(input.filters),
      layout: toJson(input.layout),
      isShared: input.isShared,
    };
    const row = await this.prisma.$transaction(async (tx) => {
      const saved = before
        ? await tx.savedReport.update({ where: { id: before.id }, data, include })
        : await tx.savedReport.create({
            data: { ...data, tenantId: user.tenantId, ownerId: user.userId },
            include,
          });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: before ? 'saved_report.updated' : 'saved_report.created',
          entityType: 'SavedReport',
          entityId: saved.id,
          data: toJson({ ...input }),
        },
        tx,
      );
      return saved;
    });
    return this.toDto(user, row);
  }

  async remove(user: CurrentUserContext, id: string): Promise<void> {
    const row = await this.find(user, id);
    if (!this.canManage(user, row)) {
      throw new ForbiddenException(
        'Only its owner, or someone with full access to reports, can remove it',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.savedReport.delete({ where: { id } });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'saved_report.removed',
          entityType: 'SavedReport',
          entityId: id,
          data: toJson({ name: row.name, reportKey: row.reportKey }),
        },
        tx,
      );
    });
  }

  /** Runs the base report with the saved filters (and any changed now), then the layout. */
  async run(
    user: CurrentUserContext,
    id: string,
    override: ReportQuery = {},
  ): Promise<{ saved: SavedReportDto; query: ReportQuery; result: ReportResult }> {
    const saved = await this.get(user, id);
    const query = savedReportQuery(saved.filters, indiaToday(), override);
    const base = await this.reports.run(user, saved.reportKey, query);
    let result: ReportResult;
    try {
      result = applyReportLayout(base, saved.layout);
    } catch (error) {
      if (error instanceof ReportLayoutError) throw new BadRequestException(error.message);
      throw error;
    }
    const slug = saved.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return {
      saved,
      query,
      result: { ...result, key: slug || result.key, title: saved.name },
    };
  }
}
