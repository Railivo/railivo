import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { ReportQuery } from '@railivo/shared';
import { TRANSPORT_MODES, type TransportMode } from '@railivo/shared';
import { branchScope } from '../access/access.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Today in India as YYYY-MM-DD. */
export function indiaToday(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

/** Whole days between two YYYY-MM-DD dates. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** A timestamp as an Indian date, YYYY-MM-DD. */
export function indiaDate(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** The checked filters for one report run. */
export interface ReportContext {
  user: CurrentUserContext;
  tenantId: string;
  from: string;
  to: string;
  branchId?: string;
  mode?: TransportMode;
  stationId?: string;
  partyId?: string;
  agentId?: string;
  groupBy?: string;
  side?: string;
}

export function buildContext(user: CurrentUserContext, q: ReportQuery): ReportContext {
  const today = indiaToday();
  const from = q.from && DATE.test(q.from) ? q.from : `${today.slice(0, 8)}01`;
  const to = q.to && DATE.test(q.to) ? q.to : today;
  if (from > to) throw new BadRequestException('The start date is after the end date');
  if (daysBetween(from, to) > 3 * 366)
    throw new BadRequestException('Choose a period of three years or less');
  const id = (v?: string) => (v && UUID.test(v) ? v : undefined);
  const branchId = id(q.branchId);
  if (branchId && user.branchIds.length && !user.branchIds.includes(branchId)) {
    throw new ForbiddenException("You don't have access to this branch");
  }
  return {
    user,
    tenantId: user.tenantId,
    from,
    to,
    branchId,
    mode: TRANSPORT_MODES.includes(q.mode as TransportMode) ? (q.mode as TransportMode) : undefined,
    stationId: id(q.stationId),
    partyId: id(q.partyId),
    agentId: id(q.agentId),
    groupBy: q.groupBy || undefined,
    side: q.side || undefined,
  };
}

/** Branch filter plus the user's branch limits, for any table with a branchId. */
export function branchWhere(ctx: ReportContext) {
  return {
    ...branchScope(ctx.user.branchIds),
    ...(ctx.branchId ? { branchId: ctx.branchId } : {}),
  };
}

/** Start and end of the period as timestamps (Indian days). */
export function timeRange(ctx: ReportContext) {
  return {
    gte: new Date(`${ctx.from}T00:00:00+05:30`),
    lte: new Date(`${ctx.to}T23:59:59.999+05:30`),
  };
}

export function dateRange(ctx: ReportContext) {
  return { gte: new Date(ctx.from), lte: new Date(ctx.to) };
}

/** Bilties matching the filters (optionally without the date range). */
export function biltyWhere(
  ctx: ReportContext,
  { dates = true, includeCancelled = false } = {},
): Prisma.BiltyWhereInput {
  const and: Prisma.BiltyWhereInput[] = [];
  if (ctx.stationId) {
    and.push({ OR: [{ originStationId: ctx.stationId }, { destinationStationId: ctx.stationId }] });
  }
  if (ctx.partyId) {
    and.push({ OR: [{ consignorPartyId: ctx.partyId }, { consigneePartyId: ctx.partyId }] });
  }
  return {
    tenantId: ctx.tenantId,
    ...branchWhere(ctx),
    ...(ctx.mode ? { mode: ctx.mode } : {}),
    ...(includeCancelled ? {} : { status: { not: 'CANCELLED' } }),
    ...(dates ? { biltyDate: dateRange(ctx) } : {}),
    ...(and.length ? { AND: and } : {}),
  };
}

/** The party a bilty is billed to. */
export function billedParty(b: {
  billTo: 'CONSIGNOR' | 'CONSIGNEE';
  consignorName: string;
  consigneeName: string;
  consignorGstin: string | null;
  consigneeGstin: string | null;
  consignorPartyId: string | null;
  consigneePartyId: string | null;
}) {
  return b.billTo === 'CONSIGNOR'
    ? { id: b.consignorPartyId, name: b.consignorName, gstin: b.consignorGstin }
    : { id: b.consigneePartyId, name: b.consigneeName, gstin: b.consigneeGstin };
}
