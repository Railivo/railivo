import { ForbiddenException, Injectable } from '@nestjs/common';
import type { LeaseholderAreaDto, LeaseSheetDto, RequirementSheetDto } from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { RequirementsService } from '../requirements/requirements.service';
import { SettingsService } from '../settings/settings.service';
import { ShareService } from '../share/share.service';

/**
 * What a signed-in leaseholder sees (decision 0041): the work assigned to them and the loads on
 * their leases, built by the same code as the private links they used to get, so they never see
 * more than a link would show: no other customers, no freight, no To Pay.
 */
@Injectable()
export class LeaseholderAreaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requirements: RequirementsService,
    private readonly share: ShareService,
    private readonly settings: SettingsService,
  ) {}

  async overview(user: CurrentUserContext): Promise<LeaseholderAreaDto> {
    const me = await this.prisma.user.findFirst({
      where: { id: user.userId, tenantId: user.tenantId, isActive: true },
      select: { leaseholder: { select: { id: true, name: true, isActive: true } } },
    });
    const holder = me?.leaseholder;
    if (!holder?.isActive) {
      throw new ForbiddenException(
        'Your login is not linked to a leaseholder. Contact the office.',
      );
    }
    const tenantId = user.tenantId;
    const since = new Date(Date.now() - 30 * 86_400_000);
    const monthStart = new Date(
      `${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 8)}01T00:00:00+05:30`,
    );
    const [assigned, loads, mr, profile] = await Promise.all([
      this.prisma.requirement.findMany({
        where: { tenantId, status: 'ASSIGNED', assigneeType: 'LEASEHOLDER', assigneeId: holder.id },
        orderBy: { assignedAt: 'desc' },
        select: { id: true },
        take: 50,
      }),
      this.prisma.load.findMany({
        where: {
          tenantId,
          leaseholderId: holder.id,
          bookingType: 'LEASE',
          status: { not: 'CANCELLED' },
          createdAt: { gte: since },
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
        take: 50,
      }),
      this.prisma.load.aggregate({
        where: {
          tenantId,
          leaseholderId: holder.id,
          bookingType: 'LEASE',
          status: { not: 'CANCELLED' },
          createdAt: { gte: monthStart },
        },
        _sum: { mrAmountPaise: true },
      }),
      this.settings.ensureDefaults(tenantId),
    ]);
    const work = (
      await Promise.all(assigned.map((r) => this.requirements.sheet(tenantId, r.id)))
    ).filter((s): s is RequirementSheetDto => !!s);
    const sheets: LeaseSheetDto[] = await Promise.all(
      loads.map((l) => this.share.leaseSheet(tenantId, l.id)),
    );
    return {
      leaseholderName: holder.name,
      company: { name: profile.brandName ?? profile.legalName, phone: profile.phone },
      work,
      loads: sheets,
      mrThisMonthPaise: mr._sum.mrAmountPaise ?? 0,
    };
  }
}
