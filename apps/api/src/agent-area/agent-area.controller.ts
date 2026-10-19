import { Controller, ForbiddenException, Get, Query } from '@nestjs/common';
import { AGENT_AREA_ROLES, type AgentAreaSummary } from '@railivo/shared';
import type { CurrentUserContext } from '../auth/auth.types';
import { Can, CurrentUser, Roles } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

/**
 * What an agent (or their station staff) sees after logging in: only bilties leaving from or
 * arriving at their agent's stations (docs/PLAN.md section 5.5).
 */
@Controller('agent')
@Roles(...AGENT_AREA_ROLES)
@Can('bilties:VIEW')
export class AgentAreaController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('bilties')
  async bilties(
    @CurrentUser() user: CurrentUserContext,
    @Query('search') search?: string,
  ): Promise<AgentAreaSummary> {
    const me = await this.prisma.user.findFirst({
      where: { id: user.userId, tenantId: user.tenantId },
      select: {
        agent: {
          select: {
            id: true,
            name: true,
            isActive: true,
            stations: { select: { station: { select: { id: true, code: true, name: true } } } },
          },
        },
      },
    });
    const agent = me?.agent;
    if (!agent?.isActive) {
      throw new ForbiddenException(
        'Your login is not linked to an active agent. Contact the office.',
      );
    }
    const stations = agent.stations.map((s) => s.station);
    const stationIds = stations.map((s) => s.id);
    const term = search?.trim();

    const rows = await this.prisma.bilty.findMany({
      where: {
        tenantId: user.tenantId,
        status: { not: 'CANCELLED' },
        OR: [{ originStationId: { in: stationIds } }, { destinationStationId: { in: stationIds } }],
        ...(term
          ? {
              AND: [
                {
                  OR: [
                    { number: { contains: term, mode: 'insensitive' } },
                    { consignorName: { contains: term, mode: 'insensitive' } },
                    { consigneeName: { contains: term, mode: 'insensitive' } },
                    { vehicleNumber: { contains: term, mode: 'insensitive' } },
                  ],
                },
              ],
            }
          : {}),
      },
      include: {
        originStation: { select: { code: true } },
        destinationStation: { select: { code: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return {
      agent: { id: agent.id, name: agent.name },
      stations,
      bilties: rows.map((b) => ({
        id: b.id,
        number: b.number,
        status: b.status,
        mode: b.mode,
        biltyDate: b.biltyDate.toISOString().slice(0, 10),
        originCity: b.originCity,
        destinationCity: b.destinationCity,
        originCode: b.originStation?.code ?? null,
        destinationCode: b.destinationStation?.code ?? null,
        consignorName: b.consignorName,
        consigneeName: b.consigneeName,
        packages: b.packages,
        chargeableWeightGrams: b.chargeableWeightGrams,
        paymentType: b.paymentType,
        grandTotalPaise: b.grandTotalPaise,
        isOutgoing: stationIds.includes(b.originStationId ?? ''),
        isIncoming: stationIds.includes(b.destinationStationId ?? ''),
        vehicleNumber: b.vehicleNumber,
        consigneeMobile: b.consigneeMobile,
        consignorMobile: b.consignorMobile,
        balancePaise: b.balancePaise,
        deliveryType: b.deliveryType,
      })),
    };
  }
}
