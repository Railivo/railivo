import { Controller, Get } from '@nestjs/common';
import { ADMIN_PANEL_ROLES } from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

export interface AdminOverview {
  tenant: { id: string; name: string; slug: string };
  activeUsers: number;
}

@Controller('admin')
@Roles(...ADMIN_PANEL_ROLES)
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('overview')
  async overview(@CurrentUser() user: CurrentUserContext): Promise<AdminOverview> {
    const [tenant, activeUsers] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({
        where: { id: user.tenantId },
        select: { id: true, name: true, slug: true },
      }),
      this.prisma.user.count({ where: { tenantId: user.tenantId, isActive: true } }),
    ]);
    return { tenant, activeUsers };
  }
}
