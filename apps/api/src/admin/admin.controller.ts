import { Controller, Get } from '@nestjs/common';
import { ADMIN_PANEL_ROLES } from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

export interface AdminOverview {
  tenant: { id: string; name: string; slug: string };
  activeUsers: number;
  stations: number;
  stationsWithoutAgent: number;
  activeAgents: number;
  activeRates: number;
  leaseholders: number;
  biltiesToday: number;
  biltiesThisMonth: number;
  branches: number;
}

/** Today's date in India, as YYYY-MM-DD. */
function indiaToday(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

@Controller('admin')
@Roles(...ADMIN_PANEL_ROLES)
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('overview')
  async overview(@CurrentUser() user: CurrentUserContext): Promise<AdminOverview> {
    const tenantId = user.tenantId;
    const today = indiaToday();
    const notCancelled = { tenantId, status: { not: 'CANCELLED' as const } };
    const [
      tenant,
      activeUsers,
      stations,
      stationsWithoutAgent,
      activeAgents,
      activeRates,
      leaseholders,
      biltiesToday,
      biltiesThisMonth,
      branches,
    ] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({
        where: { id: tenantId },
        select: { id: true, name: true, slug: true },
      }),
      this.prisma.user.count({ where: { tenantId, isActive: true } }),
      this.prisma.station.count({ where: { tenantId, isActive: true } }),
      this.prisma.station.count({
        where: { tenantId, isActive: true, agents: { none: { agent: { isActive: true } } } },
      }),
      this.prisma.agent.count({ where: { tenantId, isActive: true } }),
      this.prisma.rate.count({ where: { tenantId, isActive: true } }),
      this.prisma.leaseholder.count({ where: { tenantId, isActive: true } }),
      this.prisma.bilty.count({ where: { ...notCancelled, biltyDate: new Date(today) } }),
      this.prisma.bilty.count({
        where: { ...notCancelled, biltyDate: { gte: new Date(`${today.slice(0, 7)}-01`) } },
      }),
      this.prisma.branch.count({ where: { tenantId, isActive: true } }),
    ]);
    return {
      tenant,
      activeUsers,
      stations,
      stationsWithoutAgent,
      activeAgents,
      activeRates,
      leaseholders,
      biltiesToday,
      biltiesThisMonth,
      branches,
    };
  }
}
