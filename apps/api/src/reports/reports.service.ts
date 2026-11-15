import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  AT_DESTINATION_STATUSES,
  CLAIM_KIND_LABELS,
  CLAIM_STATUS_LABELS,
  type ClaimKind,
  type ClaimStatus,
  COMMISSION_EARNER_LABELS,
  type CommissionEarner,
  can,
  displayCustomValue,
  formatInr,
  LOAD_STATUS_LABELS,
  PAYMENT_MODE_LABELS,
  PAYMENT_TYPE_LABELS,
  REPORT_ROW_LIMIT,
  REPORTS,
  type ReportCell,
  type ReportColumn,
  type ReportColumnType,
  type ReportDefinition,
  type ReportQuery,
  type ReportResult,
  reportByKey,
  SHIPMENT_STATUS_LABELS,
  type StoredCustomValues,
  stateByCode,
  TRANSPORT_MODE_LABELS,
} from '@railivo/shared';
import { branchScope } from '../access/access.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { CustomFieldsService, storedValues } from '../custom-fields/custom-fields.service';
import { RemittancesService } from '../delivery/remittances.service';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  billedParty,
  biltyWhere,
  branchWhere,
  buildContext,
  dateRange,
  daysBetween,
  indiaDate,
  indiaToday,
  isoDate,
  type ReportContext,
  timeRange,
} from './report-context';

type Row = Record<string, ReportCell>;
interface Body {
  columns: ReportColumn[];
  rows: Row[];
  /** Columns to total; default: every money, int and weight column. */
  totals?: string[] | false;
  notice?: string | null;
}

const c = (key: string, label: string, type: ReportColumnType = 'text'): ReportColumn => ({
  key,
  label,
  type,
});

const route = (b: {
  originStation: { code: string } | null;
  originCity: string;
  destinationStation: { code: string } | null;
  destinationCity: string;
}) =>
  `${b.originStation?.code ?? b.originCity} → ${b.destinationStation?.code ?? b.destinationCity}`;

const stationsInclude = {
  originStation: { select: { code: true } },
  destinationStation: { select: { code: true } },
} as const;

function groupRows<T>(
  items: T[],
  keyOf: (t: T) => string,
  fill: (key: string, items: T[]) => Row,
): Row[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = keyOf(item);
    const list = groups.get(k);
    if (list) list.push(item);
    else groups.set(k, [item]);
  }
  return [...groups.entries()].map(([k, list]) => fill(k, list));
}

const sum = <T>(items: T[], f: (t: T) => number) => items.reduce((s, t) => s + f(t), 0);
const avg = (values: number[]) =>
  values.length ? Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10 : null;

/** Runs the reports in docs/PLAN.md section 9c. Every query is scoped to the tenant and branches. */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remittances: RemittancesService,
    private readonly customFields: CustomFieldsService,
  ) {}

  /** The reports this user may open. */
  catalogue(user: CurrentUserContext): ReportDefinition[] {
    return REPORTS.filter((r) => can(user.permissions, r.permission[0], r.permission[1]));
  }

  async run(user: CurrentUserContext, key: string, query: ReportQuery): Promise<ReportResult> {
    const def = reportByKey(key);
    if (!def) throw new NotFoundException('Report not found');
    if (!can(user.permissions, def.permission[0], def.permission[1])) {
      throw new ForbiddenException("You don't have permission to see this report");
    }
    const ctx = buildContext(user, query);
    const base = { key, title: def.title, subtitle: await this.subtitle(def, ctx) };
    if (def.requires === 'party' && !ctx.partyId) {
      return {
        ...base,
        columns: [],
        rows: [],
        totals: null,
        notice: 'Choose a party to see its ledger.',
        truncated: false,
      };
    }
    const body = await this.body(key, ctx);
    const truncated = body.rows.length > REPORT_ROW_LIMIT;
    const rows = truncated ? body.rows.slice(0, REPORT_ROW_LIMIT) : body.rows;
    const totalKeys =
      body.totals === false
        ? []
        : (body.totals ??
          body.columns
            .filter((col) => ['money', 'int', 'weight'].includes(col.type))
            .map((col) => col.key));
    const totals = totalKeys.length
      ? Object.fromEntries(
          totalKeys.map((k) => [
            k,
            sum(rows, (r) => (typeof r[k] === 'number' ? (r[k] as number) : 0)),
          ]),
        )
      : null;
    return { ...base, columns: body.columns, rows, totals, notice: body.notice ?? null, truncated };
  }

  private body(key: string, ctx: ReportContext): Promise<Body> {
    const reports: Record<string, (ctx: ReportContext) => Promise<Body>> = {
      'bilty-register': (x) => this.biltyRegister(x),
      'bookings-summary': (x) => this.bookingsSummary(x),
      routes: (x) => this.routes(x),
      parties: (x) => this.parties(x),
      cancelled: (x) => this.cancelled(x),
      charges: (x) => this.charges(x),
      'day-book': (x) => this.dayBook(x),
      'to-pay-outstanding': (x) => this.toPayOutstanding(x),
      'agent-collections': (x) => this.agentCollections(x),
      'agent-balances': (x) => this.agentBalances(x),
      'tbb-outstanding': (x) => this.tbbOutstanding(x),
      'party-ledger': (x) => this.partyLedger(x),
      'gst-register': (x) => this.gstRegister(x),
      'gst-summary': (x) => this.gstSummary(x),
      'load-register': (x) => this.loadRegister(x),
      'in-transit': (x) => this.inTransit(x),
      'sent-to-hubs': (x) => this.sentToHubs(x),
      'loading-charges': (x) => this.loadingCharges(x),
      'deliveries-pending': (x) => this.deliveriesPending(x),
      claims: (x) => this.claims(x),
      commissions: (x) => this.commissions(x),
      'transit-time': (x) => this.transitTime(x),
      'eway-compliance': (x) => this.ewayCompliance(x),
      'agent-work': (x) => this.agentWork(x),
      'agent-performance': (x) => this.agentPerformance(x),
      'leaseholder-loads': (x) => this.leaseholderLoads(x),
      margin: (x) => this.margin(x),
      'audit-log': (x) => this.auditLog(x),
      'login-history': (x) => this.loginHistory(x),
    };
    const run = reports[key];
    if (!run) throw new NotFoundException('Report not found');
    return run(ctx);
  }

  /** The filters in words, e.g. "1 Oct 2026 – 20 Oct 2026 · Branch RJT · Rail". */
  private async subtitle(def: ReportDefinition, ctx: ReportContext): Promise<string> {
    const parts: string[] = [];
    const day = (d: string) =>
      new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    if (def.filters.includes('dateRange')) parts.push(`${day(ctx.from)} – ${day(ctx.to)}`);
    else parts.push(`As on ${day(indiaToday())}`);
    const [branch, station, party, agent] = await Promise.all([
      ctx.branchId
        ? this.prisma.branch.findFirst({ where: { id: ctx.branchId, tenantId: ctx.tenantId } })
        : null,
      ctx.stationId
        ? this.prisma.station.findFirst({ where: { id: ctx.stationId, tenantId: ctx.tenantId } })
        : null,
      ctx.partyId
        ? this.prisma.party.findFirst({ where: { id: ctx.partyId, tenantId: ctx.tenantId } })
        : null,
      ctx.agentId
        ? this.prisma.agent.findFirst({ where: { id: ctx.agentId, tenantId: ctx.tenantId } })
        : null,
    ]);
    if (branch) parts.push(`Branch ${branch.code}`);
    else if (ctx.user.branchIds.length) parts.push('Your branches');
    if (ctx.mode) parts.push(TRANSPORT_MODE_LABELS[ctx.mode]);
    if (station) parts.push(`Station ${station.code}`);
    if (party) parts.push(party.name);
    if (agent) parts.push(`Agent ${agent.name}`);
    const option = [...(def.groupByOptions ?? []), ...(def.sideOptions ?? [])].find(
      (o) => o.value === ctx.groupBy || o.value === ctx.side,
    );
    if (option) parts.push(`By ${option.label.toLowerCase()}`);
    return parts.join(' · ');
  }

  /* ---------- Bookings ---------- */

  private async biltyRegister(ctx: ReportContext): Promise<Body> {
    const bilties = await this.prisma.bilty.findMany({
      where: biltyWhere(ctx),
      include: { ...stationsInclude, branch: { select: { code: true } } },
      orderBy: [{ biltyDate: 'asc' }, { number: 'asc' }],
      take: REPORT_ROW_LIMIT + 1,
    });
    // The company's own bilty fields marked "show in reports" become extra columns.
    const extra = (await this.customFields.list(ctx.tenantId, 'BILTY')).filter(
      (d) => d.isActive && d.showOnReport,
    );
    const extraColumn = (d: (typeof extra)[number]): ReportColumn =>
      c(
        `cf_${d.key}`,
        d.label,
        d.type === 'MONEY' || (d.type === 'FORMULA' && d.formulaFormat === 'MONEY')
          ? 'money'
          : d.type === 'WEIGHT'
            ? 'weight'
            : d.type === 'DATE'
              ? 'date'
              : 'text',
      );
    const extraCell = (d: (typeof extra)[number], v: unknown): ReportCell => {
      if (v === undefined || v === null || v === '') return null;
      if (d.type === 'MONEY' || d.type === 'WEIGHT' || d.type === 'DATE')
        return v as number | string;
      // Formula money is kept in rupees; report money columns are paise.
      if (d.type === 'FORMULA' && d.formulaFormat === 'MONEY')
        return Math.round((v as number) * 100);
      return displayCustomValue(d, v as StoredCustomValues[string]);
    };
    return {
      columns: [
        c('date', 'Date', 'date'),
        c('number', 'Bilty no.'),
        c('branch', 'Branch'),
        c('mode', 'Mode'),
        c('route', 'Route'),
        c('consignor', 'Consignor'),
        c('consignee', 'Consignee'),
        c('payment', 'Payment'),
        c('packages', 'Pkgs', 'int'),
        c('weight', 'Weight', 'weight'),
        c('freight', 'Freight', 'money'),
        c('charges', 'Charges', 'money'),
        c('taxable', 'Taxable', 'money'),
        c('tax', 'GST', 'money'),
        c('total', 'Total', 'money'),
        c('status', 'Status'),
        ...extra.map(extraColumn),
      ],
      rows: bilties.map((b) => ({
        ...Object.fromEntries(
          extra.map((d) => [`cf_${d.key}`, extraCell(d, storedValues(b.customFields)[d.key])]),
        ),
        date: isoDate(b.biltyDate),
        number: b.number,
        branch: b.branch.code,
        mode: TRANSPORT_MODE_LABELS[b.mode],
        route: route(b),
        consignor: b.consignorName,
        consignee: b.consigneeName,
        payment: PAYMENT_TYPE_LABELS[b.paymentType],
        packages: b.packages,
        weight: b.chargeableWeightGrams,
        freight: b.freightPaise,
        charges: b.chargesTotalPaise,
        taxable: b.subtotalPaise,
        tax: b.totalTaxPaise,
        total: b.grandTotalPaise,
        status: SHIPMENT_STATUS_LABELS[b.status],
      })),
    };
  }

  private async bookingsSummary(ctx: ReportContext): Promise<Body> {
    const by = ['day', 'month', 'branch', 'mode', 'paymentType'].includes(ctx.groupBy ?? '')
      ? (ctx.groupBy as string)
      : 'day';
    const bilties = await this.prisma.bilty.findMany({
      where: biltyWhere(ctx),
      select: {
        biltyDate: true,
        mode: true,
        paymentType: true,
        packages: true,
        chargeableWeightGrams: true,
        subtotalPaise: true,
        totalTaxPaise: true,
        grandTotalPaise: true,
        branch: { select: { code: true } },
      },
      orderBy: { biltyDate: 'asc' },
    });
    const keyOf = (b: (typeof bilties)[number]) =>
      by === 'month'
        ? isoDate(b.biltyDate).slice(0, 7)
        : by === 'branch'
          ? b.branch.code
          : by === 'mode'
            ? TRANSPORT_MODE_LABELS[b.mode]
            : by === 'paymentType'
              ? PAYMENT_TYPE_LABELS[b.paymentType]
              : isoDate(b.biltyDate);
    return {
      columns: [
        c(
          'group',
          by === 'day'
            ? 'Date'
            : by === 'month'
              ? 'Month'
              : by === 'branch'
                ? 'Branch'
                : by === 'mode'
                  ? 'Mode'
                  : 'Payment',
        ),
        c('bilties', 'Bilties', 'int'),
        c('packages', 'Pkgs', 'int'),
        c('weight', 'Weight', 'weight'),
        c('taxable', 'Taxable', 'money'),
        c('tax', 'GST', 'money'),
        c('total', 'Total', 'money'),
      ],
      rows: groupRows(bilties, keyOf, (k, list) => ({
        group: k,
        bilties: list.length,
        packages: sum(list, (b) => b.packages),
        weight: sum(list, (b) => b.chargeableWeightGrams),
        taxable: sum(list, (b) => b.subtotalPaise),
        tax: sum(list, (b) => b.totalTaxPaise),
        total: sum(list, (b) => b.grandTotalPaise),
      })),
    };
  }

  private async routes(ctx: ReportContext): Promise<Body> {
    const bilties = await this.prisma.bilty.findMany({
      where: biltyWhere(ctx),
      include: stationsInclude,
    });
    const rows = groupRows(bilties, route, (k, list) => ({
      route: k,
      bilties: list.length,
      packages: sum(list, (b) => b.packages),
      weight: sum(list, (b) => b.chargeableWeightGrams),
      taxable: sum(list, (b) => b.subtotalPaise),
      total: sum(list, (b) => b.grandTotalPaise),
    })).sort((a, b) => (b.total as number) - (a.total as number));
    return {
      columns: [
        c('route', 'Route'),
        c('bilties', 'Bilties', 'int'),
        c('packages', 'Pkgs', 'int'),
        c('weight', 'Weight', 'weight'),
        c('taxable', 'Taxable', 'money'),
        c('total', 'Total', 'money'),
      ],
      rows,
    };
  }

  private async parties(ctx: ReportContext): Promise<Body> {
    const side = ['consignor', 'consignee'].includes(ctx.side ?? '') ? ctx.side : 'billTo';
    const bilties = await this.prisma.bilty.findMany({ where: biltyWhere(ctx) });
    const who = (b: (typeof bilties)[number]) =>
      side === 'consignor'
        ? { name: b.consignorName, gstin: b.consignorGstin }
        : side === 'consignee'
          ? { name: b.consigneeName, gstin: b.consigneeGstin }
          : billedParty(b);
    const rows = groupRows(
      bilties,
      (b) => `${who(b).name.trim().toUpperCase()}|${who(b).gstin ?? ''}`,
      (_k, list) => {
        const first = list[0] as (typeof bilties)[number];
        const total = (t: string) =>
          sum(
            list.filter((b) => b.paymentType === t),
            (b) => b.grandTotalPaise,
          );
        return {
          party: who(first).name,
          gstin: who(first).gstin,
          bilties: list.length,
          weight: sum(list, (b) => b.chargeableWeightGrams),
          toPay: total('TO_PAY'),
          paid: total('PAID'),
          tbb: total('TBB'),
          total: sum(list, (b) => b.grandTotalPaise),
        };
      },
    ).sort((a, b) => (b.total as number) - (a.total as number));
    return {
      columns: [
        c('party', 'Party'),
        c('gstin', 'GSTIN'),
        c('bilties', 'Bilties', 'int'),
        c('weight', 'Weight', 'weight'),
        c('toPay', 'To Pay', 'money'),
        c('paid', 'Paid', 'money'),
        c('tbb', 'TBB', 'money'),
        c('total', 'Total', 'money'),
      ],
      rows,
    };
  }

  private async cancelled(ctx: ReportContext): Promise<Body> {
    const {
      biltyDate: _ignored,
      status: _status,
      ...where
    } = biltyWhere(ctx, { includeCancelled: true });
    const bilties = await this.prisma.bilty.findMany({
      where: { ...where, status: 'CANCELLED', cancelledAt: timeRange(ctx) },
      orderBy: { cancelledAt: 'asc' },
      take: REPORT_ROW_LIMIT + 1,
    });
    return {
      columns: [
        c('number', 'Bilty no.'),
        c('date', 'Bilty date', 'date'),
        c('cancelledAt', 'Cancelled', 'datetime'),
        c('reason', 'Reason'),
        c('consignor', 'Consignor'),
        c('total', 'Total', 'money'),
      ],
      rows: bilties.map((b) => ({
        number: b.number,
        date: isoDate(b.biltyDate),
        cancelledAt: b.cancelledAt?.toISOString() ?? null,
        reason: b.cancelReason,
        consignor: b.consignorName,
        total: b.grandTotalPaise,
      })),
    };
  }

  /** Claims raised in the period (decision 0051), on bilties the user may see. */
  private async claims(ctx: ReportContext): Promise<Body> {
    const claims = await this.prisma.claim.findMany({
      where: {
        tenantId: ctx.tenantId,
        createdAt: timeRange(ctx),
        bilty: branchWhere(ctx),
        ...(ctx.partyId ? { partyId: ctx.partyId } : {}),
      },
      include: {
        bilty: { select: { number: true } },
        party: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: REPORT_ROW_LIMIT + 1,
    });
    return {
      columns: [
        c('number', 'Claim no.'),
        c('raisedAt', 'Raised', 'datetime'),
        c('bilty', 'Bilty no.'),
        c('customer', 'Customer'),
        c('kind', 'What happened'),
        c('status', 'Status'),
        c('claimed', 'Asked', 'money'),
        c('settled', 'Settled', 'money'),
        c('closedAt', 'Closed', 'datetime'),
        c('outcome', 'How settled / why rejected'),
      ],
      rows: claims.map((x) => ({
        number: x.number,
        raisedAt: x.createdAt.toISOString(),
        bilty: x.bilty.number,
        customer: x.party?.name ?? null,
        kind: CLAIM_KIND_LABELS[x.kind as ClaimKind] ?? x.kind,
        status: CLAIM_STATUS_LABELS[x.status as ClaimStatus] ?? x.status,
        claimed: x.claimedPaise,
        settled: x.settledPaise,
        closedAt: x.resolvedAt?.toISOString() ?? null,
        outcome: x.resolution,
      })),
    };
  }

  /** Commissions earned in the period (decision 0061), on bilties the user may see. */
  private async commissions(ctx: ReportContext): Promise<Body> {
    const rows = await this.prisma.commission.findMany({
      where: { tenantId: ctx.tenantId, earnedAt: timeRange(ctx), bilty: branchWhere(ctx) },
      include: { bilty: { select: { number: true } } },
      orderBy: [{ earnerName: 'asc' }, { earnedAt: 'asc' }],
      take: REPORT_ROW_LIMIT + 1,
    });
    return {
      columns: [
        c('earnedAt', 'Delivered', 'datetime'),
        c('who', 'Earned by'),
        c('as', 'As'),
        c('bilty', 'Bilty no.'),
        c('rule', 'Rule'),
        c('rate', 'Rate'),
        c('amount', 'Commission', 'money'),
      ],
      rows: rows.map((x) => ({
        earnedAt: x.earnedAt.toISOString(),
        who: x.earnerName,
        as: COMMISSION_EARNER_LABELS[x.earner as CommissionEarner] ?? x.earner,
        bilty: x.bilty.number,
        rule: x.ruleName,
        rate: x.rateText,
        amount: x.amountPaise,
      })),
    };
  }

  private async charges(ctx: ReportContext): Promise<Body> {
    const charges = await this.prisma.biltyCharge.findMany({
      where: { bilty: biltyWhere(ctx) },
      select: { name: true, amountPaise: true },
    });
    const rows = groupRows(
      charges,
      (ch) => ch.name,
      (k, list) => ({
        charge: k,
        times: list.length,
        amount: sum(list, (ch) => ch.amountPaise),
      }),
    ).sort((a, b) => (b.amount as number) - (a.amount as number));
    return {
      columns: [
        c('charge', 'Charge'),
        c('times', 'Bilties', 'int'),
        c('amount', 'Amount', 'money'),
      ],
      rows,
    };
  }

  /* ---------- Money ---------- */

  private async dayBook(ctx: ReportContext): Promise<Body> {
    const [payments, remittances] = await Promise.all([
      this.prisma.collection.findMany({
        where: {
          tenantId: ctx.tenantId,
          ...branchWhere(ctx),
          collectedBy: 'OFFICE',
          cancelledAt: null,
          receivedOn: { gte: new Date(ctx.from), lte: new Date(ctx.to) },
        },
        include: { bilty: { select: { number: true, consigneeName: true } } },
      }),
      // Money from agents isn't tied to a branch: shown only without a branch filter or limit.
      ctx.branchId || ctx.user.branchIds.length
        ? Promise.resolve([])
        : this.prisma.remittance.findMany({
            where: {
              tenantId: ctx.tenantId,
              cancelledAt: null,
              receivedOn: { gte: new Date(ctx.from), lte: new Date(ctx.to) },
            },
            include: { agent: { select: { name: true } } },
          }),
    ]);
    const rows: Row[] = [
      ...payments.map((p) => ({
        date: isoDate(p.receivedOn),
        type: 'Payment on bilty',
        against: `${p.bilty.number} · ${p.bilty.consigneeName}`,
        mode: PAYMENT_MODE_LABELS[p.mode],
        reference: p.reference,
        by: p.createdByName,
        amount: p.amountPaise,
      })),
      ...remittances.map((r) => ({
        date: isoDate(r.receivedOn),
        type: 'From agent',
        against: r.agent.name,
        mode: PAYMENT_MODE_LABELS[r.mode],
        reference: r.reference,
        by: r.createdByName,
        amount: r.amountPaise,
      })),
    ].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const byMode = groupRows(
      rows,
      (r) => String(r.mode),
      (k, list) => ({ k, v: sum(list, (r) => r.amount as number) }),
    );
    return {
      columns: [
        c('date', 'Date', 'date'),
        c('type', 'Type'),
        c('against', 'Bilty / agent'),
        c('mode', 'Mode'),
        c('reference', 'Reference'),
        c('by', 'Recorded by'),
        c('amount', 'Amount', 'money'),
      ],
      rows,
      notice: byMode.length
        ? `By mode: ${byMode.map((m) => `${m.k} ${formatInr(m.v as number)}`).join(' · ')}. Agent collections count when the agent sends the money.`
        : null,
    };
  }

  private async agentStationIds(ctx: ReportContext): Promise<string[] | null> {
    if (!ctx.agentId) return null;
    const rows = await this.prisma.agentStation.findMany({
      where: { agentId: ctx.agentId, agent: { tenantId: ctx.tenantId } },
      select: { stationId: true },
    });
    return rows.map((r) => r.stationId);
  }

  private async toPayOutstanding(ctx: ReportContext): Promise<Body> {
    const agentStations = await this.agentStationIds(ctx);
    const { AND: _and, ...base } = biltyWhere({ ...ctx, stationId: undefined }, { dates: false });
    const bilties = await this.prisma.bilty.findMany({
      where: {
        ...base,
        paymentType: 'TO_PAY',
        collectedPaise: { lt: this.prisma.bilty.fields.balancePaise },
        ...(ctx.stationId ? { destinationStationId: ctx.stationId } : {}),
        ...(agentStations ? { destinationStationId: { in: agentStations } } : {}),
      },
      include: stationsInclude,
      orderBy: { biltyDate: 'asc' },
      take: REPORT_ROW_LIMIT + 1,
    });
    const today = indiaToday();
    return {
      columns: [
        c('number', 'Bilty no.'),
        c('date', 'Date', 'date'),
        c('route', 'Route'),
        c('consignee', 'Consignee'),
        c('mobile', 'Mobile'),
        c('status', 'Status'),
        c('days', 'Days', 'int'),
        c('balance', 'To Pay', 'money'),
        c('collected', 'Collected', 'money'),
        c('due', 'Due', 'money'),
      ],
      rows: bilties.map((b) => ({
        number: b.number,
        date: isoDate(b.biltyDate),
        route: route(b),
        consignee: b.consigneeName,
        mobile: b.consigneeMobile,
        status: SHIPMENT_STATUS_LABELS[b.status],
        days: daysBetween(isoDate(b.biltyDate), today),
        balance: b.balancePaise,
        collected: b.collectedPaise,
        due: b.balancePaise - b.collectedPaise,
      })),
      totals: ['balance', 'collected', 'due'],
    };
  }

  private async agentCollections(ctx: ReportContext): Promise<Body> {
    const rows = await this.prisma.collection.findMany({
      where: {
        tenantId: ctx.tenantId,
        ...branchWhere(ctx),
        collectedBy: 'AGENT',
        cancelledAt: null,
        receivedOn: { gte: new Date(ctx.from), lte: new Date(ctx.to) },
        ...(ctx.agentId ? { agentId: ctx.agentId } : {}),
      },
      include: { bilty: { select: { number: true } }, agent: { select: { name: true } } },
      orderBy: [{ receivedOn: 'asc' }],
      take: REPORT_ROW_LIMIT + 1,
    });
    return {
      columns: [
        c('date', 'Date', 'date'),
        c('agent', 'Agent'),
        c('bilty', 'Bilty no.'),
        c('mode', 'Mode'),
        c('amount', 'Collected', 'money'),
        c('charge', 'Service charge', 'money'),
        c('owes', 'Owes', 'money'),
        c('sent', 'Sent', 'money'),
        c('toSend', 'Still to send', 'money'),
      ],
      rows: rows.map((r) => ({
        date: isoDate(r.receivedOn),
        agent: r.agent?.name ?? null,
        bilty: r.bilty.number,
        mode: PAYMENT_MODE_LABELS[r.mode],
        amount: r.amountPaise,
        charge: r.serviceChargePaise,
        owes: r.agentDuePaise,
        sent: r.remittedPaise,
        toSend: r.agentDuePaise - r.remittedPaise,
      })),
    };
  }

  private async agentBalances(ctx: ReportContext): Promise<Body> {
    const balances = await this.remittances.balances(ctx.tenantId);
    return {
      columns: [
        c('agent', 'Agent'),
        c('phone', 'Phone'),
        c('collected', 'Collected', 'money'),
        c('charges', 'Service charges', 'money'),
        c('sent', 'Sent', 'money'),
        c('toSend', 'Still to send', 'money'),
        c('oldest', 'Oldest unsent', 'date'),
      ],
      rows: balances.map((b) => ({
        agent: b.agent.name,
        phone: b.agent.phone,
        collected: b.collectedPaise,
        charges: b.serviceChargePaise,
        sent: b.remittedPaise,
        toSend: b.outstandingPaise,
        oldest: b.oldestUnremittedOn,
      })),
    };
  }

  private async tbbOutstanding(ctx: ReportContext): Promise<Body> {
    const { AND: _and, ...base } = biltyWhere({ ...ctx, partyId: undefined }, { dates: false });
    const bilties = await this.prisma.bilty.findMany({
      where: {
        ...base,
        paymentType: 'TBB',
        collectedPaise: { lt: this.prisma.bilty.fields.balancePaise },
        ...(ctx.partyId
          ? {
              OR: [
                { billTo: 'CONSIGNOR', consignorPartyId: ctx.partyId },
                { billTo: 'CONSIGNEE', consigneePartyId: ctx.partyId },
              ],
            }
          : {}),
      },
    });
    const today = indiaToday();
    const bucket = (d: number) => (d <= 30 ? 'b30' : d <= 60 ? 'b60' : d <= 90 ? 'b90' : 'bOld');
    const rows = groupRows(
      bilties,
      (b) =>
        billedParty(b).id ?? `${billedParty(b).name.toUpperCase()}|${billedParty(b).gstin ?? ''}`,
      (_k, list) => {
        const first = list[0] as (typeof bilties)[number];
        const due = (b: (typeof bilties)[number]) => b.balancePaise - b.collectedPaise;
        const inBucket = (name: string) =>
          sum(
            list.filter((b) => bucket(daysBetween(isoDate(b.biltyDate), today)) === name),
            due,
          );
        return {
          party: billedParty(first).name,
          gstin: billedParty(first).gstin,
          bilties: list.length,
          b30: inBucket('b30'),
          b60: inBucket('b60'),
          b90: inBucket('b90'),
          bOld: inBucket('bOld'),
          total: sum(list, due),
        };
      },
    ).sort((a, b) => (b.total as number) - (a.total as number));
    return {
      columns: [
        c('party', 'Party'),
        c('gstin', 'GSTIN'),
        c('bilties', 'Bilties', 'int'),
        c('b30', '0–30 days', 'money'),
        c('b60', '31–60 days', 'money'),
        c('b90', '61–90 days', 'money'),
        c('bOld', 'Over 90 days', 'money'),
        c('total', 'Total due', 'money'),
      ],
      rows,
    };
  }

  private async partyLedger(ctx: ReportContext): Promise<Body> {
    const party = await this.prisma.party.findFirst({
      where: { id: ctx.partyId, tenantId: ctx.tenantId },
    });
    if (!party) throw new NotFoundException('Party not found');
    const billed: Prisma.BiltyWhereInput = {
      tenantId: ctx.tenantId,
      ...branchWhere(ctx),
      status: { not: 'CANCELLED' },
      OR: [
        { billTo: 'CONSIGNOR', consignorPartyId: party.id },
        { billTo: 'CONSIGNEE', consigneePartyId: party.id },
      ],
    };
    const [bilties, payments] = await Promise.all([
      this.prisma.bilty.findMany({ where: { ...billed, biltyDate: { lte: new Date(ctx.to) } } }),
      this.prisma.collection.findMany({
        where: { cancelledAt: null, bilty: billed, receivedOn: { lte: new Date(ctx.to) } },
        include: { bilty: { select: { number: true } } },
      }),
    ]);
    type Entry = {
      date: string;
      particulars: string;
      bilty: string;
      debit: number;
      credit: number;
    };
    const entries: Entry[] = [];
    for (const b of bilties) {
      const date = isoDate(b.biltyDate);
      entries.push({
        date,
        particulars: `Bilty (${PAYMENT_TYPE_LABELS[b.paymentType]})`,
        bilty: b.number,
        debit: b.grandTotalPaise,
        credit: 0,
      });
      if (b.advancePaise)
        entries.push({
          date,
          particulars: 'Advance at booking',
          bilty: b.number,
          debit: 0,
          credit: b.advancePaise,
        });
    }
    for (const p of payments) {
      entries.push({
        date: isoDate(p.receivedOn),
        particulars: `Payment (${PAYMENT_MODE_LABELS[p.mode]}${p.reference ? ` ${p.reference}` : ''})`,
        bilty: p.bilty.number,
        debit: 0,
        credit: p.amountPaise,
      });
    }
    entries.sort((a, b) => a.date.localeCompare(b.date) || b.debit - a.debit);
    const opening = sum(
      entries.filter((e) => e.date < ctx.from),
      (e) => e.debit - e.credit,
    );
    let balance = opening;
    const rows: Row[] = [
      {
        date: ctx.from,
        particulars: 'Opening balance',
        bilty: null,
        debit: null,
        credit: null,
        balance: opening,
      },
    ];
    for (const e of entries.filter((x) => x.date >= ctx.from)) {
      balance += e.debit - e.credit;
      rows.push({ ...e, balance });
    }
    return {
      columns: [
        c('date', 'Date', 'date'),
        c('particulars', 'Particulars'),
        c('bilty', 'Bilty no.'),
        c('debit', 'Billed', 'money'),
        c('credit', 'Received', 'money'),
        c('balance', 'Balance', 'money'),
      ],
      rows,
      totals: ['debit', 'credit'],
      notice: `${party.name}${party.gstin ? ` · GSTIN ${party.gstin}` : ''}. Closing balance ${formatInr(balance)}.`,
    };
  }

  /* ---------- GST ---------- */

  private async gstRegister(ctx: ReportContext): Promise<Body> {
    const bilties = await this.prisma.bilty.findMany({
      where: biltyWhere(ctx),
      orderBy: [{ biltyDate: 'asc' }, { number: 'asc' }],
      take: REPORT_ROW_LIMIT + 1,
    });
    return {
      columns: [
        c('date', 'Date', 'date'),
        c('number', 'Bilty no.'),
        c('type', 'B2B / B2C'),
        c('party', 'Billed to'),
        c('gstin', 'GSTIN'),
        c('pos', 'Place of supply'),
        c('rate', 'Rate %', 'percent'),
        c('taxable', 'Taxable', 'money'),
        c('cgst', 'CGST', 'money'),
        c('sgst', 'SGST', 'money'),
        c('utgst', 'UTGST', 'money'),
        c('igst', 'IGST', 'money'),
        c('total', 'Invoice value', 'money'),
        c('issuedUnder', 'Our GSTIN'),
      ],
      rows: bilties.map((b) => {
        const p = billedParty(b);
        return {
          date: isoDate(b.biltyDate),
          number: b.number,
          type: p.gstin ? 'B2B' : 'B2C',
          party: p.name,
          gstin: p.gstin,
          pos: `${b.placeOfSupply} ${stateByCode(b.placeOfSupply)?.name ?? ''}`.trim(),
          rate: b.gstRateBps / 100,
          taxable: b.subtotalPaise,
          cgst: b.cgstPaise,
          sgst: b.sgstPaise,
          utgst: b.utgstPaise,
          igst: b.igstPaise,
          total: b.grandTotalPaise,
          issuedUnder: b.branchGstin,
        };
      }),
      totals: ['taxable', 'cgst', 'sgst', 'utgst', 'igst', 'total'],
    };
  }

  private async gstSummary(ctx: ReportContext): Promise<Body> {
    const bilties = await this.prisma.bilty.findMany({ where: biltyWhere(ctx) });
    const money = (list: typeof bilties) => ({
      bilties: list.length,
      taxable: sum(list, (b) => b.subtotalPaise),
      cgst: sum(list, (b) => b.cgstPaise),
      sgst: sum(list, (b) => b.sgstPaise),
      utgst: sum(list, (b) => b.utgstPaise),
      igst: sum(list, (b) => b.igstPaise),
      tax: sum(list, (b) => b.totalTaxPaise),
    });
    const moneyColumns = [
      c('bilties', 'Bilties', 'int'),
      c('taxable', 'Taxable', 'money'),
      c('cgst', 'CGST', 'money'),
      c('sgst', 'SGST', 'money'),
      c('utgst', 'UTGST', 'money'),
      c('igst', 'IGST', 'money'),
      c('tax', 'Total GST', 'money'),
    ];
    if (ctx.groupBy === 'sac') {
      const modes = await this.prisma.modeSetting.findMany({ where: { tenantId: ctx.tenantId } });
      const sac = (mode: string) => modes.find((m) => m.mode === mode)?.sacCode ?? null;
      const missing = [
        ...new Set(bilties.filter((b) => !sac(b.mode)).map((b) => TRANSPORT_MODE_LABELS[b.mode])),
      ];
      return {
        columns: [
          c('sac', 'SAC'),
          c('mode', 'Mode'),
          c('rate', 'Rate %', 'percent'),
          ...moneyColumns,
        ],
        rows: groupRows(
          bilties,
          (b) => `${b.mode}|${b.gstRateBps}`,
          (_k, list) => {
            const first = list[0] as (typeof bilties)[number];
            return {
              sac: sac(first.mode) ?? 'Not set',
              mode: TRANSPORT_MODE_LABELS[first.mode],
              rate: first.gstRateBps / 100,
              ...money(list),
            };
          },
        ),
        notice: missing.length
          ? `Set the SAC code for ${missing.join(', ')} in Settings → Transport modes (confirm the code with your CA).`
          : null,
      };
    }
    return {
      columns: [
        c('rate', 'Rate %', 'percent'),
        c('pos', 'Place of supply'),
        c('taxType', 'Tax'),
        ...moneyColumns,
      ],
      rows: groupRows(
        bilties,
        (b) => `${b.gstRateBps}|${b.placeOfSupply}|${b.taxType}`,
        (_k, list) => {
          const first = list[0] as (typeof bilties)[number];
          return {
            rate: first.gstRateBps / 100,
            pos: `${first.placeOfSupply} ${stateByCode(first.placeOfSupply)?.name ?? ''}`.trim(),
            taxType: first.taxType.replace('_', ' + '),
            ...money(list),
          };
        },
      ),
    };
  }

  /* ---------- Operations ---------- */

  /** Station codes and leaseholder names for loads, which store ids only. */
  private async loadNames(ctx: ReportContext) {
    const [stations, leaseholders] = await Promise.all([
      this.prisma.station.findMany({
        where: { tenantId: ctx.tenantId },
        select: { id: true, code: true },
      }),
      this.prisma.leaseholder.findMany({
        where: { tenantId: ctx.tenantId },
        select: { id: true, name: true },
      }),
    ]);
    const code = new Map(stations.map((st) => [st.id, st.code]));
    const lh = new Map(leaseholders.map((l) => [l.id, l.name]));
    return {
      station: (id: string) => code.get(id) ?? '?',
      stationOrNull: (id: string | null) => (id ? (code.get(id) ?? null) : null),
      leaseholder: (id: string | null) => (id ? (lh.get(id) ?? null) : null),
    };
  }

  private loadWhere(ctx: ReportContext): Prisma.LoadWhereInput {
    return {
      tenantId: ctx.tenantId,
      ...branchWhere(ctx),
      status: { not: 'CANCELLED' },
      createdAt: timeRange(ctx),
      ...(ctx.stationId
        ? { OR: [{ originStationId: ctx.stationId }, { destinationStationId: ctx.stationId }] }
        : {}),
    };
  }

  private async loadRegister(ctx: ReportContext): Promise<Body> {
    const names = await this.loadNames(ctx);
    const loads = await this.prisma.load.findMany({
      where: this.loadWhere(ctx),
      include: {
        bilties: {
          where: { status: { not: 'CANCELLED' } },
          select: { packages: true, chargeableWeightGrams: true },
        },
      },
      orderBy: { createdAt: 'asc' },
      take: REPORT_ROW_LIMIT + 1,
    });
    return {
      columns: [
        c('date', 'Created', 'date'),
        c('number', 'Load no.'),
        c('route', 'Route'),
        c('train', 'Train'),
        c('leaseholder', 'Leaseholder'),
        c('bilties', 'Bilties', 'int'),
        c('packages', 'Pkgs', 'int'),
        c('weight', 'Weight', 'weight'),
        c('pwb', 'PWB / RR'),
        c('mr', 'MR no.'),
        c('mrAmount', 'MR amount', 'money'),
        c('status', 'Status'),
      ],
      rows: loads.map((l) => ({
        date: indiaDate(l.createdAt),
        number: l.number,
        route: `${names.station(l.originStationId)} → ${names.stationOrNull(l.destinationStationId) ?? 'several'}`,
        train: l.trainNumber,
        leaseholder: names.leaseholder(l.leaseholderId) ?? null,
        bilties: l.bilties.length,
        packages: sum(l.bilties, (b) => b.packages),
        weight: sum(l.bilties, (b) => b.chargeableWeightGrams),
        pwb: l.pwbNumber,
        mr: l.mrNumber,
        mrAmount: l.mrAmountPaise,
        status: LOAD_STATUS_LABELS[l.status],
      })),
    };
  }

  private async sentToHubs(ctx: ReportContext): Promise<Body> {
    const items = await this.prisma.hubDispatchItem.findMany({
      where: {
        dispatch: {
          tenantId: ctx.tenantId,
          status: { in: ['SENT', 'RECEIVED'] },
          ...branchWhere(ctx),
        },
        bilty: { loadId: null, status: { not: 'CANCELLED' } },
      },
      include: {
        dispatch: {
          include: { hub: { select: { name: true } }, agent: { select: { name: true } } },
        },
        bilty: { include: stationsInclude },
      },
      orderBy: [{ dispatch: { sentOn: 'asc' } }, { createdAt: 'asc' }],
      take: REPORT_ROW_LIMIT + 1,
    });
    const now = Date.now();
    return {
      columns: [
        c('hub', 'Hub'),
        c('where', 'Where'),
        c('hours', 'Waiting (hours)', 'int'),
        c('dispatch', 'Dispatch'),
        c('sentOn', 'Sent', 'date'),
        c('vehicle', 'Vehicle'),
        c('agent', 'Loading agent'),
        c('number', 'Bilty no.'),
        c('route', 'Route'),
        c('consignee', 'Consignee'),
        c('packages', 'Pkgs', 'int'),
        c('weight', 'Weight', 'weight'),
      ],
      rows: items.map((i) => ({
        hub: i.dispatch.hub.name,
        where: i.receivedAt ? 'At the hub' : 'On the way',
        hours: Math.floor((now - (i.receivedAt ?? i.dispatch.createdAt).getTime()) / 3_600_000),
        dispatch: i.dispatch.number,
        sentOn: isoDate(i.dispatch.sentOn),
        vehicle: i.dispatch.vehicleNumber,
        agent: i.dispatch.agent?.name ?? null,
        number: i.bilty.number,
        route: route(i.bilty),
        consignee: i.bilty.consigneeName,
        packages: i.bilty.packages,
        weight: i.bilty.chargeableWeightGrams,
      })),
      totals: ['packages', 'weight'],
    };
  }

  private async loadingCharges(ctx: ReportContext): Promise<Body> {
    const rows = await this.prisma.loadingCharge.findMany({
      where: {
        tenantId: ctx.tenantId,
        ...branchScope(ctx.user.branchIds),
        chargedOn: dateRange(ctx),
        ...(ctx.agentId ? { agentId: ctx.agentId } : {}),
      },
      include: {
        agent: { select: { name: true } },
        load: { select: { number: true, trainNumber: true } },
        dispatch: { select: { number: true } },
      },
      orderBy: [{ chargedOn: 'asc' }, { createdAt: 'asc' }],
      take: REPORT_ROW_LIMIT + 1,
    });
    const statusLabel = {
      PENDING: 'Waiting for approval',
      APPROVED: 'Approved',
      REJECTED: 'Rejected',
    } as const;
    const byType = groupRows(
      rows.filter((r) => r.status !== 'REJECTED'),
      (r) => r.type,
      (k, list) => ({ k, total: sum(list, (r) => r.amountPaise) }),
    );
    return {
      columns: [
        c('date', 'Date', 'date'),
        c('agent', 'Loading agent'),
        c('type', 'Charge'),
        c('for', 'Load / dispatch'),
        c('train', 'Train'),
        c('note', 'Note'),
        c('amount', 'Amount', 'money'),
        c('paid', 'Paid', 'money'),
        c('status', 'Status'),
        c('by', 'Entered by'),
      ],
      rows: rows.map((r) => ({
        date: isoDate(r.chargedOn),
        agent: r.agent.name,
        type: r.type,
        for: r.load?.number ?? r.dispatch?.number ?? null,
        train: r.load?.trainNumber ?? null,
        note: r.note,
        // Rejected charges are listed but not counted.
        amount: r.status === 'REJECTED' ? 0 : r.amountPaise,
        paid: r.paidPaise,
        status: statusLabel[r.status],
        by: r.enteredByName,
      })),
      totals: ['amount', 'paid'],
      notice: byType.length
        ? `By type: ${byType.map((t) => `${t.k} ${formatInr(t.total as number)}`).join(' · ')}`
        : null,
    };
  }

  private async inTransit(ctx: ReportContext): Promise<Body> {
    const bilties = await this.prisma.bilty.findMany({
      where: {
        ...biltyWhere(ctx, { dates: false }),
        status: { in: ['MANIFESTED', 'HANDED_TO_RAIL', 'IN_TRANSIT', 'ARRIVED_AT_DESTINATION'] },
      },
      include: { ...stationsInclude, load: { select: { number: true, trainNumber: true } } },
      orderBy: { biltyDate: 'asc' },
      take: REPORT_ROW_LIMIT + 1,
    });
    const today = indiaToday();
    return {
      columns: [
        c('number', 'Bilty no.'),
        c('date', 'Date', 'date'),
        c('route', 'Route'),
        c('load', 'Load'),
        c('train', 'Train'),
        c('status', 'Status'),
        c('days', 'Days since booking', 'int'),
        c('packages', 'Pkgs', 'int'),
      ],
      rows: bilties.map((b) => ({
        number: b.number,
        date: isoDate(b.biltyDate),
        route: route(b),
        load: b.load?.number ?? null,
        train: b.load?.trainNumber ?? b.vehicleNumber,
        status: SHIPMENT_STATUS_LABELS[b.status],
        days: daysBetween(isoDate(b.biltyDate), today),
        packages: b.packages,
      })),
      totals: ['packages'],
    };
  }

  private async deliveriesPending(ctx: ReportContext): Promise<Body> {
    const { AND: _and, ...base } = biltyWhere({ ...ctx, stationId: undefined }, { dates: false });
    const bilties = await this.prisma.bilty.findMany({
      where: {
        ...base,
        status: { in: [...AT_DESTINATION_STATUSES] },
        ...(ctx.stationId ? { destinationStationId: ctx.stationId } : {}),
      },
      include: {
        ...stationsInclude,
        events: {
          where: { toStatus: 'RECEIVED_AT_DESTINATION' },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      take: REPORT_ROW_LIMIT + 1,
    });
    const today = indiaToday();
    const rows = bilties
      .map((b) => {
        const received = b.events[0] ? indiaDate(b.events[0].createdAt) : null;
        return {
          number: b.number,
          route: route(b),
          consignee: b.consigneeName,
          mobile: b.consigneeMobile,
          status: SHIPMENT_STATUS_LABELS[b.status],
          received,
          days: received ? daysBetween(received, today) : null,
          due: b.paymentType === 'TO_PAY' ? b.balancePaise - b.collectedPaise : 0,
        };
      })
      .sort((a, b) => (b.days ?? 0) - (a.days ?? 0));
    return {
      columns: [
        c('number', 'Bilty no.'),
        c('route', 'Route'),
        c('consignee', 'Consignee'),
        c('mobile', 'Mobile'),
        c('status', 'Status'),
        c('received', 'Received', 'date'),
        c('days', 'Days waiting', 'int'),
        c('due', 'To Pay due', 'money'),
      ],
      rows,
      totals: ['due'],
    };
  }

  private async transitTime(ctx: ReportContext): Promise<Body> {
    const bilties = await this.prisma.bilty.findMany({
      where: { ...biltyWhere(ctx), mode: 'RAIL' },
      include: {
        ...stationsInclude,
        events: {
          where: { toStatus: { in: ['HANDED_TO_RAIL', 'ARRIVED_AT_DESTINATION', 'DELIVERED'] } },
          select: { toStatus: true, createdAt: true },
        },
      },
    });
    const days = (a: Date | undefined, b: Date | undefined) =>
      a && b ? (b.getTime() - a.getTime()) / 86_400_000 : null;
    const at = (b: (typeof bilties)[number], s: string) =>
      b.events.find((e) => e.toStatus === s)?.createdAt;
    const rows = groupRows(bilties, route, (k, list) => {
      const values = (f: (b: (typeof bilties)[number]) => number | null) =>
        list.map(f).filter((v): v is number => v !== null);
      const booked = (b: (typeof bilties)[number]) =>
        new Date(`${isoDate(b.biltyDate)}T00:00:00+05:30`);
      return {
        route: k,
        bilties: list.length,
        delivered: list.filter((b) => at(b, 'DELIVERED')).length,
        toLoad: avg(values((b) => days(booked(b), at(b, 'HANDED_TO_RAIL')))),
        onTrain: avg(values((b) => days(at(b, 'HANDED_TO_RAIL'), at(b, 'ARRIVED_AT_DESTINATION')))),
        toDeliver: avg(values((b) => days(at(b, 'ARRIVED_AT_DESTINATION'), at(b, 'DELIVERED')))),
        total: avg(values((b) => days(booked(b), at(b, 'DELIVERED')))),
      };
    });
    return {
      columns: [
        c('route', 'Route'),
        c('bilties', 'Bilties', 'int'),
        c('delivered', 'Delivered', 'int'),
        c('toLoad', 'Days booking → loaded'),
        c('onTrain', 'Days loaded → arrived'),
        c('toDeliver', 'Days arrived → delivered'),
        c('total', 'Days booking → delivered'),
      ],
      rows,
      totals: ['bilties', 'delivered'],
    };
  }

  private async ewayCompliance(ctx: ReportContext): Promise<Body> {
    const profile = await this.prisma.companyProfile.findUnique({
      where: { tenantId: ctx.tenantId },
    });
    const threshold = BigInt(profile?.ewayBillThresholdPaise ?? 5_000_000);
    const bilties = await this.prisma.bilty.findMany({
      where: { ...biltyWhere(ctx), declaredValuePaise: { gte: threshold } },
      orderBy: { biltyDate: 'asc' },
      take: REPORT_ROW_LIMIT + 1,
    });
    const moving = [
      'HANDED_TO_RAIL',
      'IN_TRANSIT',
      'ARRIVED_AT_DESTINATION',
      'RECEIVED_AT_DESTINATION',
      'READY_FOR_COLLECTION',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ];
    const state = (b: (typeof bilties)[number]) =>
      !b.ewayBillNumber
        ? 'Missing e-way bill'
        : b.ewayUpdatedAt
          ? 'Updated'
          : moving.includes(b.status)
            ? 'Transport details not updated'
            : 'Not loaded yet';
    const rows = bilties.map((b) => ({
      number: b.number,
      date: isoDate(b.biltyDate),
      consignor: b.consignorName,
      value: Number(b.declaredValuePaise ?? 0),
      eway: b.ewayBillNumber,
      state: state(b),
      status: SHIPMENT_STATUS_LABELS[b.status],
    }));
    const problems = rows.filter(
      (r) => r.state === 'Missing e-way bill' || r.state === 'Transport details not updated',
    ).length;
    return {
      columns: [
        c('number', 'Bilty no.'),
        c('date', 'Date', 'date'),
        c('consignor', 'Consignor'),
        c('value', 'Goods value', 'money'),
        c('eway', 'E-way bill'),
        c('state', 'E-way status'),
        c('status', 'Bilty status'),
      ],
      rows,
      totals: false,
      notice: `${rows.length} bilties at or above the ${formatInr(Number(threshold))} limit; ${problems} need attention.`,
    };
  }

  /* ---------- Agents and leaseholders ---------- */

  private async agentWork(ctx: ReportContext): Promise<Body> {
    const events = await this.prisma.biltyEvent.findMany({
      where: {
        tenantId: ctx.tenantId,
        source: 'AGENT',
        createdAt: timeRange(ctx),
        ...(ctx.agentId ? { agentId: ctx.agentId } : {}),
        bilty: branchWhere(ctx),
      },
      include: { bilty: { select: { number: true } } },
      orderBy: { createdAt: 'asc' },
      take: REPORT_ROW_LIMIT + 1,
    });
    const agentIds = [...new Set(events.map((e) => e.agentId).filter((v): v is string => !!v))];
    const agents = await this.prisma.agent.findMany({
      where: { id: { in: agentIds } },
      select: { id: true, name: true },
    });
    const name = (id: string | null) => agents.find((a) => a.id === id)?.name ?? null;
    const perAgent = groupRows(
      events,
      (e) => name(e.agentId) ?? '–',
      (k, list) => ({ k, n: list.length }),
    );
    return {
      columns: [
        c('when', 'When', 'datetime'),
        c('agent', 'Agent'),
        c('by', 'Login'),
        c('bilty', 'Bilty no.'),
        c('status', 'Marked'),
        c('note', 'Note'),
      ],
      rows: events.map((e) => ({
        when: e.createdAt.toISOString(),
        agent: name(e.agentId),
        by: e.actorName,
        bilty: e.bilty.number,
        status: e.label ?? SHIPMENT_STATUS_LABELS[e.toStatus],
        note: e.note,
      })),
      totals: false,
      notice: perAgent.length
        ? `Updates per agent: ${perAgent.map((p) => `${p.k} ${p.n}`).join(' · ')}`
        : null,
    };
  }

  private async agentPerformance(ctx: ReportContext): Promise<Body> {
    const agents = await this.prisma.agent.findMany({
      where: { tenantId: ctx.tenantId, ...(ctx.agentId ? { id: ctx.agentId } : {}) },
      include: { stations: { select: { stationId: true } } },
      orderBy: { name: 'asc' },
    });
    const stationIds = [...new Set(agents.flatMap((a) => a.stations.map((s) => s.stationId)))];
    const bilties = await this.prisma.bilty.findMany({
      where: {
        tenantId: ctx.tenantId,
        ...branchWhere(ctx),
        destinationStationId: { in: stationIds },
        events: { some: { toStatus: 'ARRIVED_AT_DESTINATION', createdAt: timeRange(ctx) } },
      },
      include: {
        events: {
          where: {
            toStatus: { in: ['ARRIVED_AT_DESTINATION', 'RECEIVED_AT_DESTINATION', 'DELIVERED'] },
          },
          select: { toStatus: true, createdAt: true },
        },
      },
    });
    const hours = (a?: Date, b?: Date) => (a && b ? (b.getTime() - a.getTime()) / 3_600_000 : null);
    const at = (b: (typeof bilties)[number], s: string) =>
      b.events.find((e) => e.toStatus === s)?.createdAt;
    const rows = agents
      .map((a) => {
        const mine = new Set(a.stations.map((s) => s.stationId));
        const list = bilties.filter(
          (b) => b.destinationStationId && mine.has(b.destinationStationId),
        );
        const values = (f: (b: (typeof bilties)[number]) => number | null) =>
          list.map(f).filter((v): v is number => v !== null);
        return {
          agent: a.name,
          arrived: list.length,
          delivered: list.filter((b) => b.status === 'DELIVERED').length,
          pending: list.filter((b) => AT_DESTINATION_STATUSES.includes(b.status)).length,
          toReceive: avg(
            values((b) => hours(at(b, 'ARRIVED_AT_DESTINATION'), at(b, 'RECEIVED_AT_DESTINATION'))),
          ),
          toDeliver: avg(
            values((b) => hours(at(b, 'RECEIVED_AT_DESTINATION'), at(b, 'DELIVERED'))),
          ),
        };
      })
      .filter((r) => r.arrived > 0);
    return {
      columns: [
        c('agent', 'Agent'),
        c('arrived', 'Arrived', 'int'),
        c('delivered', 'Delivered', 'int'),
        c('pending', 'Still to deliver', 'int'),
        c('toReceive', 'Avg hours arrived → received'),
        c('toDeliver', 'Avg hours received → delivered'),
      ],
      rows,
    };
  }

  private async leaseholderLoads(ctx: ReportContext): Promise<Body> {
    const names = await this.loadNames(ctx);
    const loads = await this.prisma.load.findMany({
      where: this.loadWhere(ctx),
      include: {
        bilties: {
          where: { status: { not: 'CANCELLED' } },
          select: { chargeableWeightGrams: true },
        },
      },
    });
    const rows = groupRows(
      loads,
      (l) => names.leaseholder(l.leaseholderId) ?? 'Not recorded',
      (k, list) => ({
        leaseholder: k,
        loads: list.length,
        bilties: sum(list, (l) => l.bilties.length),
        weight: sum(list, (l) => sum(l.bilties, (b) => b.chargeableWeightGrams)),
        mr: sum(list, (l) => l.mrAmountPaise ?? 0),
        withoutMr: list.filter((l) => l.mrAmountPaise == null).length,
      }),
    );
    return {
      columns: [
        c('leaseholder', 'Leaseholder'),
        c('loads', 'Loads', 'int'),
        c('bilties', 'Bilties', 'int'),
        c('weight', 'Weight', 'weight'),
        c('mr', 'MR amount', 'money'),
        c('withoutMr', 'Loads without MR', 'int'),
      ],
      rows,
    };
  }

  /* ---------- Margin ---------- */

  private async margin(ctx: ReportContext): Promise<Body> {
    const names = await this.loadNames(ctx);
    const loads = await this.prisma.load.findMany({
      where: this.loadWhere(ctx),
      include: {
        bilties: {
          where: { status: { not: 'CANCELLED' } },
          select: { subtotalPaise: true, chargeableWeightGrams: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    const earned = (l: (typeof loads)[number]) => sum(l.bilties, (b) => b.subtotalPaise);
    const line = (label: string, list: typeof loads): Row => {
      const income = sum(list, earned);
      const cost = sum(list, (l) => l.mrAmountPaise ?? 0);
      return {
        label,
        loads: list.length,
        weight: sum(list, (l) => sum(l.bilties, (b) => b.chargeableWeightGrams)),
        income,
        cost,
        margin: income - cost,
        percent: income ? Math.round(((income - cost) / income) * 1000) / 10 : null,
      };
    };
    const byRoute = ctx.groupBy === 'route';
    const rows = byRoute
      ? groupRows(
          loads,
          (l) =>
            `${names.station(l.originStationId)} → ${names.stationOrNull(l.destinationStationId) ?? 'several'}`,
          (k, list) => line(k, list),
        )
      : loads.map((l) => line(`${l.number}${l.trainNumber ? ` · ${l.trainNumber}` : ''}`, [l]));
    const missing = loads.filter((l) => l.mrAmountPaise == null).length;
    return {
      columns: [
        c('label', byRoute ? 'Route' : 'Load'),
        c('loads', 'Loads', 'int'),
        c('weight', 'Weight', 'weight'),
        c('income', 'Freight earned (taxable)', 'money'),
        c('cost', 'MR cost', 'money'),
        c('margin', 'Margin', 'money'),
        c('percent', 'Margin %', 'percent'),
      ],
      rows,
      totals: ['loads', 'weight', 'income', 'cost', 'margin'],
      notice: missing
        ? `${missing} load(s) have no MR amount yet, so their cost shows as nothing. Agent payments are not included yet (milestone 9).`
        : 'Agent payments are not included yet (milestone 9).',
    };
  }

  /* ---------- Control ---------- */

  private async auditLog(ctx: ReportContext): Promise<Body> {
    const logs = await this.prisma.auditLog.findMany({
      where: { tenantId: ctx.tenantId, createdAt: timeRange(ctx) },
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: REPORT_ROW_LIMIT + 1,
    });
    return {
      columns: [
        c('when', 'When', 'datetime'),
        c('who', 'Who'),
        c('action', 'Action'),
        c('entity', 'Record'),
        c('details', 'Details'),
        c('ip', 'IP'),
      ],
      rows: logs.map((l) => {
        const details = l.data ? JSON.stringify(l.data) : null;
        return {
          when: l.createdAt.toISOString(),
          who: l.actor?.name ?? null,
          action: l.action,
          entity: l.entityType ? `${l.entityType} ${l.entityId ?? ''}`.trim() : null,
          details: details && details.length > 300 ? `${details.slice(0, 300)}…` : details,
          ip: l.ip,
        };
      }),
      totals: false,
    };
  }

  private async loginHistory(ctx: ReportContext): Promise<Body> {
    const logs = await this.prisma.auditLog.findMany({
      where: {
        tenantId: ctx.tenantId,
        createdAt: timeRange(ctx),
        action: {
          in: [
            'auth.login',
            'auth.login_failed',
            'auth.logout',
            'auth.password_changed',
            'auth.refresh_reuse_detected',
          ],
        },
      },
      include: { actor: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: REPORT_ROW_LIMIT + 1,
    });
    const labels: Record<string, string> = {
      'auth.login': 'Logged in',
      'auth.login_failed': 'Failed login',
      'auth.logout': 'Logged out',
      'auth.password_changed': 'Changed password',
      'auth.refresh_reuse_detected': 'Old login reused; all sessions ended',
    };
    return {
      columns: [
        c('when', 'When', 'datetime'),
        c('who', 'Who'),
        c('email', 'Email'),
        c('event', 'Event'),
        c('ip', 'IP'),
      ],
      rows: logs.map((l) => ({
        when: l.createdAt.toISOString(),
        who: l.actor?.name ?? null,
        email: l.actor?.email ?? (l.data as { email?: string } | null)?.email ?? null,
        event: labels[l.action] ?? l.action,
        ip: l.ip,
      })),
      totals: false,
    };
  }
}
