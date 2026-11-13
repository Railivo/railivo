import { Injectable } from '@nestjs/common';
import {
  AT_DESTINATION_STATUSES,
  can,
  type DashboardData,
  TRANSPORT_MODE_LABELS,
} from '@railivo/shared';
import { branchScope } from '../access/access.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { TasksService } from './tasks.service';

function indiaToday(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Live figures for the dashboard. Each block appears only for people allowed to see it. */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tasks: TasksService,
  ) {}

  async get(user: CurrentUserContext): Promise<DashboardData> {
    const today = indiaToday();
    const [bookings, operations, money, tasks, requests] = await Promise.all([
      can(user.permissions, 'bilties', 'VIEW') ? this.bookings(user, today) : null,
      can(user.permissions, 'loads', 'VIEW') ? this.operations(user, today) : null,
      can(user.permissions, 'deliveries', 'VIEW') ? this.money(user, today) : null,
      can(user.permissions, 'tasks', 'VIEW') ? this.tasks.summary(user) : null,
      can(user.permissions, 'bilties', 'VIEW') ? this.requests(user) : null,
    ]);
    return { today, bookings, operations, money, tasks, requests };
  }

  private async bookings(user: CurrentUserContext, today: string) {
    const base = {
      tenantId: user.tenantId,
      ...branchScope(user.branchIds),
      status: { not: 'CANCELLED' as const },
    };
    const from = addDays(today, -29);
    const monthStart = `${today.slice(0, 8)}01`;
    const [daily, month, byMode, routes] = await Promise.all([
      this.prisma.bilty.groupBy({
        by: ['biltyDate'],
        where: { ...base, biltyDate: { gte: new Date(from), lte: new Date(today) } },
        _count: { _all: true },
        _sum: { grandTotalPaise: true },
      }),
      this.prisma.bilty.aggregate({
        where: { ...base, biltyDate: { gte: new Date(monthStart), lte: new Date(today) } },
        _count: { _all: true },
        _sum: { grandTotalPaise: true },
      }),
      this.prisma.bilty.groupBy({
        by: ['mode'],
        where: { ...base, biltyDate: { gte: new Date(monthStart), lte: new Date(today) } },
        _count: { _all: true },
      }),
      this.prisma.bilty.findMany({
        where: { ...base, biltyDate: { gte: new Date(monthStart), lte: new Date(today) } },
        select: {
          grandTotalPaise: true,
          originCity: true,
          destinationCity: true,
          originStation: { select: { code: true } },
          destinationStation: { select: { code: true } },
        },
        take: 5000,
      }),
    ]);
    const series = Array.from({ length: 30 }, (_, i) => {
      const date = addDays(from, i);
      const row = daily.find((d) => d.biltyDate.toISOString().slice(0, 10) === date);
      return { date, bilties: row?._count._all ?? 0, valuePaise: row?._sum.grandTotalPaise ?? 0 };
    });
    const todayRow = series.at(-1) ?? { bilties: 0, valuePaise: 0 };
    const routeTotals = new Map<string, { bilties: number; valuePaise: number }>();
    for (const b of routes) {
      const key = `${b.originStation?.code ?? b.originCity} → ${b.destinationStation?.code ?? b.destinationCity}`;
      const t = routeTotals.get(key) ?? { bilties: 0, valuePaise: 0 };
      t.bilties += 1;
      t.valuePaise += b.grandTotalPaise;
      routeTotals.set(key, t);
    }
    return {
      today: { bilties: todayRow.bilties, valuePaise: todayRow.valuePaise },
      month: { bilties: month._count._all, valuePaise: month._sum.grandTotalPaise ?? 0 },
      daily: series,
      byMode: byMode.map((m) => ({ mode: TRANSPORT_MODE_LABELS[m.mode], bilties: m._count._all })),
      topRoutes: [...routeTotals.entries()]
        .map(([route, t]) => ({ route, ...t }))
        .sort((a, b) => b.bilties - a.bilties)
        .slice(0, 5),
    };
  }

  private async requests(user: CurrentUserContext) {
    // Branch-limited people count their branches' requests and those not yet routed.
    const mine = {
      tenantId: user.tenantId,
      ...(user.branchIds.length
        ? { OR: [{ branchId: null }, { branchId: { in: [...user.branchIds] } }] }
        : {}),
    };
    const since = new Date(Date.now() - 30 * 86_400_000);
    const recent = { ...mine, createdAt: { gte: since } };
    const [waiting, unanswered, total, online, booked] = await Promise.all([
      this.prisma.requirement.count({ where: { ...mine, status: 'NEW' } }),
      this.prisma.requirement.count({
        where: { ...mine, status: 'ASSIGNED', assigneeResponse: null },
      }),
      this.prisma.requirement.count({ where: recent }),
      this.prisma.requirement.count({
        where: { ...recent, source: { in: ['WEBSITE', 'PORTAL'] } },
      }),
      this.prisma.requirement.count({ where: { ...recent, status: 'BOOKED' } }),
    ]);
    return { waiting, unanswered, last30: { total, online, booked } };
  }

  private async operations(user: CurrentUserContext, today: string) {
    const tenantId = user.tenantId;
    const scope = branchScope(user.branchIds);
    const [loadsMoving, inTransitBilties, awaitingDelivery, deliveredToday] = await Promise.all([
      this.prisma.load.count({
        where: { tenantId, ...scope, status: { in: ['LOADED', 'IN_TRANSIT', 'ARRIVED'] } },
      }),
      this.prisma.bilty.count({
        where: {
          tenantId,
          ...scope,
          status: { in: ['HANDED_TO_RAIL', 'IN_TRANSIT', 'ARRIVED_AT_DESTINATION'] },
        },
      }),
      this.prisma.bilty.count({
        where: { tenantId, ...scope, status: { in: [...AT_DESTINATION_STATUSES] } },
      }),
      this.prisma.bilty.count({
        where: {
          tenantId,
          ...scope,
          status: 'DELIVERED',
          deliveredAt: { gte: new Date(`${today}T00:00:00+05:30`) },
        },
      }),
    ]);
    return { loadsMoving, inTransitBilties, awaitingDelivery, deliveredToday };
  }

  private async money(user: CurrentUserContext, today: string) {
    const tenantId = user.tenantId;
    const scope = branchScope(user.branchIds);
    const [due, agents, collected] = await Promise.all([
      this.prisma.bilty.aggregate({
        where: {
          tenantId,
          ...scope,
          paymentType: 'TO_PAY',
          status: { not: 'CANCELLED' },
          collectedPaise: { lt: this.prisma.bilty.fields.balancePaise },
        },
        _sum: { balancePaise: true, collectedPaise: true },
      }),
      this.prisma.collection.aggregate({
        where: { tenantId, collectedBy: 'AGENT', cancelledAt: null },
        _sum: { agentDuePaise: true, remittedPaise: true },
      }),
      this.prisma.collection.aggregate({
        where: { tenantId, ...scope, cancelledAt: null, receivedOn: new Date(today) },
        _sum: { amountPaise: true },
      }),
    ]);
    return {
      toPayDuePaise: (due._sum.balancePaise ?? 0) - (due._sum.collectedPaise ?? 0),
      agentsOwePaise: (agents._sum.agentDuePaise ?? 0) - (agents._sum.remittedPaise ?? 0),
      collectedTodayPaise: collected._sum.amountPaise ?? 0,
    };
  }
}
