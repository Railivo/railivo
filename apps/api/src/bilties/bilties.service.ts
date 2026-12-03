import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  applyChargeRules,
  type BelowFloorDetails,
  BILTY_EDITABLE_STATUSES,
  type BiltyDto,
  type BiltyInput,
  type BiltyListItem,
  belowFloor,
  billedPartyRole,
  biltyFormIssues,
  ChargeFormulaError,
  calculateBiltyTotals,
  calculateFreight,
  canTransition,
  financialYear,
  formatBiltyNumber,
  formatInr,
  outstandingPaise,
  type QuickLookupDto,
  quickLookupKey,
  resolveFormLayouts,
  resolveNotificationSettings,
  type ShipmentStatus,
  TRANSPORT_MODE_LABELS,
  type TransportMode,
} from '@railivo/shared';
import { assertBranchAllowed, branchScope } from '../access/access.service';
import { PostingsService } from '../accounts/postings.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { CustomFieldsService, storedValues } from '../custom-fields/custom-fields.service';
import { Prisma } from '../generated/prisma/client';
import { stationRefSelect, toStationRef } from '../masters/mappers';
import { PartiesService } from '../parties/parties.service';
import { PlansService } from '../platform/plans.service';
import { PrismaService } from '../prisma/prisma.service';
import { QuotationsService } from '../quotations/quotations.service';
import { RequirementsService } from '../requirements/requirements.service';
import { SettingsService } from '../settings/settings.service';
import { ShipmentEventsService } from '../shipments/shipment-events.service';
import { ApprovalsService } from './approvals.service';

const biltyInclude = {
  branch: { select: { id: true, code: true, name: true } },
  originStation: { select: stationRefSelect },
  destinationStation: { select: { ...stationRefSelect, podRequired: true } },
  createdBy: { select: { name: true } },
  charges: { orderBy: { sortOrder: 'asc' } },
  goods: { orderBy: { sortOrder: 'asc' } },
  load: { select: { id: true, number: true } },
  quotation: { select: { id: true, number: true } },
  hubDispatch: {
    select: { id: true, number: true, sentOn: true, status: true, hub: { select: { name: true } } },
  },
  hubItems: { select: { dispatchId: true, receivedAt: true } },
  // Proof-of-delivery photos, for the delivery step (docs/PLAN.md 5.10).
  _count: { select: { photos: { where: { category: 'POD', removedAt: null } } } },
} satisfies Prisma.BiltyInclude;

type BiltyRow = Prisma.BiltyGetPayload<{ include: typeof biltyInclude }>;

function isoDate(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}
function num(value: bigint | null): number | null {
  return value === null ? null : Number(value);
}

export interface BiltyListFilter {
  search?: string;
  status?: ShipmentStatus;
  mode?: TransportMode;
  from?: string;
  to?: string;
  /** Financial year, e.g. 26-27. */
  fy?: string;
}

@Injectable()
export class BiltiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly parties: PartiesService,
    private readonly events: ShipmentEventsService,
    private readonly customFields: CustomFieldsService,
    private readonly quotations: QuotationsService,
    private readonly postings: PostingsService,
    private readonly approvals: ApprovalsService,
    private readonly requirements: RequirementsService,
    private readonly plans: PlansService,
  ) {}

  async list(
    tenantId: string,
    filter: BiltyListFilter = {},
    branchIds: readonly string[] = [],
  ): Promise<BiltyListItem[]> {
    const term = filter.search?.trim();
    const rows = await this.prisma.bilty.findMany({
      where: {
        tenantId,
        ...branchScope(branchIds),
        ...(filter.status ? { status: filter.status } : {}),
        ...(filter.mode ? { mode: filter.mode } : {}),
        ...(filter.fy ? { fy: filter.fy } : {}),
        ...(filter.from || filter.to
          ? {
              biltyDate: {
                ...(filter.from ? { gte: new Date(filter.from) } : {}),
                ...(filter.to ? { lte: new Date(filter.to) } : {}),
              },
            }
          : {}),
        ...(term
          ? {
              OR: [
                { number: { contains: term, mode: 'insensitive' } },
                { consignorName: { contains: term, mode: 'insensitive' } },
                { consigneeName: { contains: term, mode: 'insensitive' } },
                { consignorMobile: { contains: term } },
                { consigneeMobile: { contains: term } },
                { vehicleNumber: { contains: term, mode: 'insensitive' } },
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
    return rows.map((b) => ({
      id: b.id,
      number: b.number,
      status: b.status,
      mode: b.mode,
      biltyDate: isoDate(b.biltyDate) as string,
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
    }));
  }

  async get(tenantId: string, id: string, branchIds: readonly string[] = []): Promise<BiltyDto> {
    const bilty = await this.prisma.bilty.findFirst({
      where: { id, tenantId, ...branchScope(branchIds) },
      include: biltyInclude,
    });
    if (!bilty) throw new NotFoundException('Bilty not found');
    const profile = await this.settings.ensureDefaults(tenantId);
    return this.toDto(bilty, profile);
  }

  /**
   * Quick bilty (decision 0033): the latest bilty this consignor sent, found by their mobile or
   * GSTIN, within the branches the user can see. Cancelled bilties don't count.
   */
  async quickLookup(user: CurrentUserContext, q: string): Promise<QuickLookupDto> {
    const key = quickLookupKey(q);
    if (!key) throw new BadRequestException('Type a 10-digit mobile number or a valid GSTIN');
    const last = await this.prisma.bilty.findFirst({
      where: {
        tenantId: user.tenantId,
        status: { not: 'CANCELLED' },
        ...branchScope(user.branchIds),
        ...(key.kind === 'MOBILE'
          ? { consignorMobile: { endsWith: key.value } }
          : { consignorGstin: key.value }),
      },
      orderBy: [{ biltyDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        originStation: { select: { code: true } },
        destinationStation: { select: { code: true } },
      },
    });
    if (!last) return { lastBilty: null };
    const place = (code: string | undefined, city: string | null) => code ?? city ?? '?';
    return {
      lastBilty: {
        id: last.id,
        number: last.number,
        biltyDate: last.biltyDate.toISOString().slice(0, 10),
        consignorName: last.consignorName,
        consigneeName: last.consigneeName,
        route: `${place(last.originStation?.code, last.originCity)} → ${place(last.destinationStation?.code, last.destinationCity)}`,
      },
    };
  }

  async create(user: CurrentUserContext, input: BiltyInput): Promise<BiltyDto> {
    await this.plans.assertCanBook(this.prisma, user.tenantId);
    // A new number series is created on first use; if two bilties race to create it,
    // the loser retries once and gets the next number.
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.createOnce(user, input);
      } catch (error) {
        const isRace =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          String(error.meta?.target ?? error.message).includes('BiltySequence');
        if (!isRace || attempt >= 2) throw error;
      }
    }
  }

  private async createOnce(user: CurrentUserContext, input: BiltyInput): Promise<BiltyDto> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          assertBranchAllowed(user, input.branchId);
          const prepared = await this.prepare(tx, user.tenantId, input, null);
          const { profile, branch, modeSetting } = prepared;

          const fy = financialYear(input.biltyDate);
          const sequence = await tx.biltySequence.upsert({
            where: {
              tenantId_branchId_mode_fy: {
                tenantId: user.tenantId,
                branchId: branch.id,
                mode: input.mode,
                fy,
              },
            },
            create: {
              tenantId: user.tenantId,
              branchId: branch.id,
              mode: input.mode,
              fy,
              lastSeq: 1,
            },
            update: { lastSeq: { increment: 1 } },
          });
          const number = formatBiltyNumber(profile.numberTemplate, {
            tenant: profile.tenantCode,
            branch: branch.code,
            mode: modeSetting.code,
            fy,
            seq: sequence.lastSeq,
            padding: profile.sequencePadding,
          });

          const bilty = await tx.bilty.create({
            data: {
              tenantId: user.tenantId,
              branchId: branch.id,
              mode: input.mode,
              fy,
              seq: sequence.lastSeq,
              number,
              createdById: user.userId,
              ...prepared.data,
              charges: { create: prepared.charges },
              goods: { create: prepared.goods },
            },
            include: biltyInclude,
          });
          await this.events.recordCreated(
            tx,
            await this.events.actorFor(user, 'OFFICE', tx),
            bilty.id,
            bilty.status,
          );
          await this.syncBooks(tx, user, bilty.id);
          await this.approvals.reviewFloor(tx, user, bilty, prepared.floor);
          await this.approvals.reviewCredit(tx, user, bilty.id);
          // Booked from a requirement: it is booked with this bilty, or the bilty is not made.
          if (input.requirementId) {
            await this.requirements.markBooked(tx, user, input.requirementId, bilty);
          }

          await this.audit.record(
            {
              tenantId: user.tenantId,
              actorUserId: user.userId,
              action: 'bilty.created',
              entityType: 'Bilty',
              entityId: bilty.id,
              data: toJson({
                number,
                route: `${bilty.originCity} → ${bilty.destinationCity}`,
                paymentType: bilty.paymentType,
                rateBasis: bilty.rateBasis,
                ratePerKgPaise: bilty.ratePerKgPaise,
                grandTotalPaise: bilty.grandTotalPaise,
              }),
            },
            tx,
          );
          // A bilty put on hold for approval is shown as it now is.
          const saved =
            prepared.floor || bilty.paymentType === 'TBB'
              ? await tx.bilty.findUniqueOrThrow({ where: { id: bilty.id }, include: biltyInclude })
              : bilty;
          return this.toDto(saved, profile);
        },
        { timeout: 30_000 },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        String(error.meta?.target ?? error.message).includes('number')
      ) {
        throw new ConflictException(
          'That bilty number has already been used. The numbering format probably leaves out {FY} or {BRANCH}; change it in Settings → Company.',
        );
      }
      throw error;
    }
  }

  async update(user: CurrentUserContext, id: string, input: BiltyInput): Promise<BiltyDto> {
    return this.prisma.$transaction(
      async (tx) => {
        const before = await tx.bilty.findFirst({
          where: { id, tenantId: user.tenantId, ...branchScope(user.branchIds) },
          include: biltyInclude,
        });
        if (!before) throw new NotFoundException('Bilty not found');
        if (!BILTY_EDITABLE_STATUSES.includes(before.status)) {
          throw new BadRequestException('This bilty can no longer be edited');
        }
        await this.assertNoNotes(tx, before.id, 'edited');
        if (
          before.branchId !== input.branchId ||
          before.mode !== input.mode ||
          before.fy !== financialYear(input.biltyDate)
        ) {
          throw new BadRequestException(
            'Branch, mode and financial year decide the bilty number, so they cannot be changed. Cancel this bilty and create a new one instead.',
          );
        }

        const prepared = await this.prepare(tx, user.tenantId, input, before);
        await tx.biltyCharge.deleteMany({ where: { biltyId: id } });
        await tx.biltyGoodsLine.deleteMany({ where: { biltyId: id } });
        const updated = await tx.bilty.update({
          where: { id },
          data: {
            ...prepared.data,
            charges: { create: prepared.charges },
            goods: { create: prepared.goods },
          },
          include: biltyInclude,
        });
        await this.syncBooks(tx, user, id);
        await this.approvals.reviewFloor(tx, user, updated, prepared.floor);
        await this.approvals.reviewCredit(tx, user, id);

        await this.audit.record(
          {
            tenantId: user.tenantId,
            actorUserId: user.userId,
            action: 'bilty.updated',
            entityType: 'Bilty',
            entityId: id,
            data: toJson({
              number: before.number,
              before: summary(before),
              after: summary(updated),
            }),
          },
          tx,
        );
        const saved = await tx.bilty.findUniqueOrThrow({ where: { id }, include: biltyInclude });
        return this.toDto(saved, prepared.profile);
      },
      { timeout: 30_000 },
    );
  }

  /** The bilty's sale and booking advance in the accounts book (decision 0019). */
  private async syncBooks(tx: Prisma.TransactionClient, user: CurrentUserContext, id: string) {
    const actor = { tenantId: user.tenantId, userId: user.userId };
    await this.postings.sync(tx, actor, 'BILTY', id);
    await this.postings.sync(tx, actor, 'BILTY_ADVANCE', id);
  }

  /** Notes are issued against the bilty's numbers, so they must go before the bilty changes. */
  private async assertNoNotes(tx: Prisma.TransactionClient, biltyId: string, action: string) {
    const notes = await tx.biltyNote.count({ where: { biltyId, cancelledAt: null } });
    if (notes) {
      throw new BadRequestException(
        `This bilty has credit or debit notes, so it can't be ${action}. Cancel the notes first.`,
      );
    }
  }

  async cancel(user: CurrentUserContext, id: string, reason: string): Promise<BiltyDto> {
    return this.prisma.$transaction(async (tx) => {
      const bilty = await tx.bilty.findFirst({
        where: { id, tenantId: user.tenantId, ...branchScope(user.branchIds) },
      });
      if (!bilty) throw new NotFoundException('Bilty not found');
      await this.assertNoNotes(tx, bilty.id, 'cancelled');
      if (bilty.hubDispatchId && !bilty.loadId) {
        throw new BadRequestException(
          'This bilty is on a hub dispatch. Take it off the dispatch first, then cancel it.',
        );
      }
      if (!canTransition(bilty.status, 'CANCELLED', bilty.heldFrom ?? undefined)) {
        throw new BadRequestException(
          bilty.loadId
            ? 'This bilty is on a load. Remove it from the load first, then cancel it.'
            : 'This bilty can no longer be cancelled',
        );
      }
      const actor = await this.events.actorFor(user, 'OFFICE', tx);
      await this.events.transition(tx, actor, bilty, 'CANCELLED', reason, {
        cancelledAt: new Date(),
        cancelReason: reason,
      });
      const updated = await tx.bilty.findUniqueOrThrow({ where: { id }, include: biltyInclude });
      await this.syncBooks(tx, user, id);
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'bilty.cancelled',
          entityType: 'Bilty',
          entityId: id,
          data: { number: bilty.number, fromStatus: bilty.status, reason },
        },
        tx,
      );
      const profile = await this.settings.ensureDefaults(user.tenantId, tx);
      return this.toDto(updated, profile);
    });
  }

  /** Everything about a bilty that comes from masters, settings and calculation. */
  private async prepare(
    tx: Prisma.TransactionClient,
    tenantId: string,
    input: BiltyInput,
    existing: BiltyRow | null,
  ) {
    const profile = await this.settings.ensureDefaults(tenantId, tx);

    // Fields the company made required in Settings → Form layout (docs/PLAN.md 9d, 3F-4c).
    const missing = biltyFormIssues(resolveFormLayouts(profile.formLayouts).bilty, input);
    if (missing.length) {
      throw new BadRequestException({ message: 'Validation failed', issues: missing });
    }

    const branch = await tx.branch.findFirst({ where: { id: input.branchId, tenantId } });
    if (!branch) throw new NotFoundException('Branch not found');
    if (!branch.isActive && !existing)
      throw new BadRequestException(`Branch ${branch.code} is inactive`);

    const modeSetting = await tx.modeSetting.findUnique({
      where: { tenantId_mode: { tenantId, mode: input.mode } },
    });
    if (!modeSetting?.enabled && !existing) {
      throw new BadRequestException(
        `${TRANSPORT_MODE_LABELS[input.mode]} bilties are switched off in Settings → Transport modes`,
      );
    }
    const gstRateBps = existing ? existing.gstRateBps : (modeSetting?.gstRateBps ?? 0);

    // Route
    let originStationId: string | null = null;
    let originCode: string | null = null;
    let destinationCode: string | null = null;
    let destinationStationId: string | null = null;
    let originCity: string;
    let destinationCity: string;
    let routeLabel: string;
    if (input.mode === 'RAIL') {
      const stations = await tx.station.findMany({
        where: {
          tenantId,
          id: { in: [input.originStationId, input.destinationStationId] as string[] },
        },
        select: { ...stationRefSelect },
      });
      const origin = stations.find((s) => s.id === input.originStationId);
      const destination = stations.find((s) => s.id === input.destinationStationId);
      if (!origin || !destination) throw new NotFoundException('Station not found');
      originStationId = origin.id;
      destinationStationId = destination.id;
      originCity = origin.city.name;
      destinationCity = destination.city.name;
      routeLabel = `${origin.code} → ${destination.code}`;
      originCode = origin.code;
      destinationCode = destination.code;
    } else {
      originCity = input.originCity as string;
      destinationCity = input.destinationCity as string;
      routeLabel = `${originCity} → ${destinationCity}`;
    }

    // Freight: rail per-kg rates come from the rate master, unless the bilty is made from an
    // accepted quotation, whose agreed rate is used (docs/PLAN.md 5.11).
    let ratePerKgPaise: number | null = null;
    let minChargePaise: number | null = null;
    let rateId: string | null = null;
    let freightPaise: number;
    let quotationId: string | null = null;
    const quoted = input.quotationLineId
      ? await this.quotations.rateForBilty(tx, tenantId, input.quotationLineId, {
          mode: input.mode,
          rateBasis: input.rateBasis,
          originStationId,
          destinationStationId,
          originCity,
          destinationCity,
          biltyDate: input.biltyDate,
        })
      : null;
    if (quoted) quotationId = quoted.quotationId;
    if (quoted && input.rateBasis === 'PER_KG') {
      ratePerKgPaise = quoted.line.ratePerKgPaise as number;
      minChargePaise = quoted.line.minChargePaise;
      freightPaise = calculateFreight({
        weightGrams: input.chargeableWeightGrams,
        ratePerKgPaise,
        minChargePaise,
      }).freightPaise;
    } else if (quoted) {
      freightPaise = quoted.line.fixedAmountPaise as number;
    } else if (input.rateBasis === 'PER_KG') {
      if (input.mode === 'RAIL') {
        const rate = await tx.rate.findFirst({
          where: {
            tenantId,
            originStationId: originStationId as string,
            destinationStationId: destinationStationId as string,
            isActive: true,
          },
        });
        if (!rate) {
          throw new BadRequestException(
            `No rate in the rate master for ${routeLabel}. Use a fixed amount, or ask an admin to add the rate.`,
          );
        }
        ratePerKgPaise = rate.ratePerKgPaise;
        minChargePaise = rate.minChargePaise;
        rateId = rate.id;
      } else {
        ratePerKgPaise = input.ratePerKgPaise as number;
      }
      freightPaise = calculateFreight({
        weightGrams: input.chargeableWeightGrams,
        ratePerKgPaise,
        minChargePaise,
      }).freightPaise;
    } else {
      freightPaise = input.fixedAmountPaise as number;
    }

    // A fixed rail freight well under the rate master's price for the same weight needs a
    // manager's approval (decision 0031). Agreed quotation rates were approved with the quote.
    let floor: BelowFloorDetails | null = null;
    if (
      !quoted &&
      input.rateBasis === 'FIXED' &&
      input.mode === 'RAIL' &&
      profile.floorDiscountPercent
    ) {
      const master = await tx.rate.findFirst({
        where: {
          tenantId,
          originStationId: originStationId as string,
          destinationStationId: destinationStationId as string,
          isActive: true,
        },
      });
      if (master) {
        floor = belowFloor(
          freightPaise,
          calculateFreight({
            weightGrams: input.chargeableWeightGrams,
            ratePerKgPaise: master.ratePerKgPaise,
            minChargePaise: master.minChargePaise,
          }).freightPaise,
          profile.floorDiscountPercent,
        );
      }
    }

    // Charges must use this tenant's charge types. Formula charges work out their amounts and
    // automatic ones add themselves (docs/PLAN.md 9d); the API is the authority.
    const chargeTypes = await tx.chargeType.findMany({ where: { tenantId } });
    for (const c of input.charges) {
      if (c.chargeTypeId && !chargeTypes.some((t) => t.id === c.chargeTypeId)) {
        throw new NotFoundException('Charge type not found');
      }
    }
    let chargeLines: ReturnType<typeof applyChargeRules>;
    try {
      chargeLines = applyChargeRules(input.charges, chargeTypes, {
        mode: input.mode,
        payment_type: input.paymentType,
        delivery_type: input.deliveryType,
        risk_type: input.riskType,
        packages: input.packages,
        actual_weight: input.actualWeightGrams / 1000,
        chargeable_weight: input.chargeableWeightGrams / 1000,
        declared_value: input.declaredValuePaise == null ? null : input.declaredValuePaise / 100,
        freight: freightPaise / 100,
        origin: originCode,
        destination: destinationCode,
        branch: branch.code,
      });
    } catch (error) {
      if (error instanceof ChargeFormulaError) throw new BadRequestException(error.message);
      throw error;
    }

    // Parties and who is billed.
    const consignorParty = await this.parties.resolveForBilty(tx, tenantId, input.consignor);
    const consigneeParty = await this.parties.resolveForBilty(tx, tenantId, input.consignee);
    const billTo = billedPartyRole(input.paymentType, input.billTo);
    const billed = billTo === 'CONSIGNOR' ? input.consignor : input.consignee;
    const billedParty = billTo === 'CONSIGNOR' ? consignorParty : consigneeParty;
    if (input.paymentType === 'TBB' && !billedParty.isCreditCustomer) {
      throw new BadRequestException(
        `${billedParty.name} is not set up as a credit (TBB) customer. Mark them as a credit customer in Parties first.`,
      );
    }

    let totals: ReturnType<typeof calculateBiltyTotals>;
    try {
      totals = calculateBiltyTotals({
        freightPaise,
        chargesPaise: chargeLines.map((c) => c.amountPaise),
        advancePaise: input.advancePaise,
        gstRateBps,
        supplierStateCode: branch.stateCode,
        // Goods are handed over for transport at the issuing branch.
        originStateCode: branch.stateCode,
        billedPartyGstin: billed.gstin ?? null,
        roundOff: profile.roundOffTotals,
      });
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }

    const data = {
      biltyDate: new Date(input.biltyDate),
      branchGstin: existing ? existing.branchGstin : branch.gstin,
      branchStateCode: existing ? existing.branchStateCode : branch.stateCode,
      originStationId,
      destinationStationId,
      originCity,
      destinationCity,
      vehicleNumber: input.vehicleNumber ?? null,
      consignorPartyId: consignorParty.id,
      consignorName: input.consignor.name,
      consignorAddress: input.consignor.address ?? null,
      consignorGstin: input.consignor.gstin ?? null,
      consignorMobile: input.consignor.mobile ?? null,
      consigneePartyId: consigneeParty.id,
      consigneeName: input.consignee.name,
      consigneeAddress: input.consignee.address ?? null,
      consigneeGstin: input.consignee.gstin ?? null,
      consigneeMobile: input.consignee.mobile ?? null,
      deliveryAddress: input.deliveryAddress ?? null,
      invoiceNumber: input.invoiceNumber ?? null,
      invoiceDate: input.invoiceDate ? new Date(input.invoiceDate) : null,
      declaredValuePaise:
        input.declaredValuePaise == null ? null : BigInt(input.declaredValuePaise),
      ewayBillNumber: input.ewayBillNumber ?? null,
      packages: input.packages,
      packing: input.packing ?? null,
      contents: input.contents ?? null,
      actualWeightGrams: input.actualWeightGrams,
      chargeableWeightGrams: input.chargeableWeightGrams,
      rateBasis: input.rateBasis,
      rateId,
      ratePerKgPaise,
      minChargePaise,
      fixedAmountPaise: input.rateBasis === 'FIXED' ? (input.fixedAmountPaise ?? null) : null,
      freightPaise,
      paymentType: input.paymentType,
      billTo,
      advancePaise: input.advancePaise,
      gstRateBps,
      taxType: totals.taxType,
      placeOfSupply: totals.placeOfSupply,
      chargesTotalPaise: totals.chargesTotalPaise,
      subtotalPaise: totals.subtotalPaise,
      cgstPaise: totals.cgstPaise,
      sgstPaise: totals.sgstPaise,
      utgstPaise: totals.utgstPaise,
      igstPaise: totals.igstPaise,
      totalTaxPaise: totals.totalTaxPaise,
      roundOffPaise: totals.roundOffPaise,
      grandTotalPaise: totals.grandTotalPaise,
      balancePaise: totals.balancePaise,
      deliveryType: input.deliveryType,
      riskType: input.riskType,
      insuranceCompany: input.riskType === 'INSURED' ? (input.insuranceCompany ?? null) : null,
      insurancePolicyNumber:
        input.riskType === 'INSURED' ? (input.insurancePolicyNumber ?? null) : null,
      insurancePolicyDate:
        input.riskType === 'INSURED' && input.insurancePolicyDate
          ? new Date(input.insurancePolicyDate)
          : null,
      insuredAmountPaise:
        input.riskType === 'INSURED' && input.insuredAmountPaise != null
          ? BigInt(input.insuredAmountPaise)
          : null,
      remarks: input.remarks ?? null,
      hideAmounts: input.hideAmounts,
      quotationId,
      quotationLineId: quoted ? input.quotationLineId : null,
    };

    const charges = chargeLines.map((c, index) => ({
      chargeTypeId: c.chargeTypeId ?? null,
      name: c.name,
      amountPaise: c.amountPaise,
      note: c.note ?? null,
      overridden: c.overridden ?? false,
      sortOrder: index,
    }));

    const goods = input.goods.map((g, index) => ({
      description: g.description,
      packing: g.packing ?? null,
      packages: g.packages ?? null,
      weightGrams: g.weightGrams ?? null,
      hsnCode: g.hsnCode ?? null,
      sortOrder: index,
    }));

    // The company's custom fields, checked against this bilty (docs/PLAN.md 9d).
    const customFields = await this.customFields.apply(
      tenantId,
      'BILTY',
      input.customFields,
      {
        mode: input.mode,
        payment_type: input.paymentType,
        delivery_type: input.deliveryType,
        risk_type: input.riskType,
        packages: input.packages,
        actual_weight: input.actualWeightGrams / 1000,
        chargeable_weight: input.chargeableWeightGrams / 1000,
        declared_value: input.declaredValuePaise == null ? null : input.declaredValuePaise / 100,
        freight: freightPaise / 100,
        origin: originCode,
        destination: destinationCode,
        branch: branch.code,
      },
      tx,
    );
    return {
      profile,
      branch,
      modeSetting: modeSetting ?? { code: input.mode },
      data: { ...data, customFields },
      charges,
      goods,
      floor,
    };
  }

  private toDto(
    b: BiltyRow,
    profile: { ewayBillThresholdPaise: number; notificationSettings: unknown },
  ): BiltyDto {
    const ewayThresholdPaise = profile.ewayBillThresholdPaise;
    const warnings: string[] = [];
    const declared = num(b.declaredValuePaise);
    if (
      ewayThresholdPaise > 0 &&
      declared !== null &&
      declared >= ewayThresholdPaise &&
      !b.ewayBillNumber
    ) {
      warnings.push(
        `Declared value is ${formatInr(declared)}, at or above ${formatInr(ewayThresholdPaise)}, but there is no e-way bill number.`,
      );
    }
    if (b.status !== 'CANCELLED' && !b.vehicleNumber) {
      warnings.push(
        'Train / vehicle number not entered yet. It is required once the goods are loaded.',
      );
    }
    return {
      id: b.id,
      number: b.number,
      status: b.status,
      branch: { ...b.branch, gstin: b.branchGstin, stateCode: b.branchStateCode },
      mode: b.mode,
      biltyDate: isoDate(b.biltyDate) as string,
      createdAt: b.createdAt.toISOString(),
      createdBy: b.createdBy?.name ?? null,
      originStation: b.originStation ? toStationRef(b.originStation) : null,
      destinationStation: b.destinationStation ? toStationRef(b.destinationStation) : null,
      originCity: b.originCity,
      destinationCity: b.destinationCity,
      vehicleNumber: b.vehicleNumber,
      consignor: {
        partyId: b.consignorPartyId,
        name: b.consignorName,
        address: b.consignorAddress,
        gstin: b.consignorGstin,
        mobile: b.consignorMobile,
      },
      consignee: {
        partyId: b.consigneePartyId,
        name: b.consigneeName,
        address: b.consigneeAddress,
        gstin: b.consigneeGstin,
        mobile: b.consigneeMobile,
      },
      deliveryAddress: b.deliveryAddress,
      invoiceNumber: b.invoiceNumber,
      invoiceDate: isoDate(b.invoiceDate),
      declaredValuePaise: declared,
      ewayBillNumber: b.ewayBillNumber,
      packages: b.packages,
      packing: b.packing,
      contents: b.contents,
      actualWeightGrams: b.actualWeightGrams,
      chargeableWeightGrams: b.chargeableWeightGrams,
      rateBasis: b.rateBasis,
      ratePerKgPaise: b.ratePerKgPaise,
      minChargePaise: b.minChargePaise,
      fixedAmountPaise: b.fixedAmountPaise,
      charges: b.charges.map((c) => ({
        id: c.id,
        chargeTypeId: c.chargeTypeId,
        name: c.name,
        amountPaise: c.amountPaise,
        note: c.note,
        overridden: c.overridden,
      })),
      goods: b.goods.map((g) => ({
        description: g.description,
        packing: g.packing,
        packages: g.packages,
        weightGrams: g.weightGrams,
        hsnCode: g.hsnCode,
      })),
      paymentType: b.paymentType,
      billTo: b.billTo,
      deliveryType: b.deliveryType,
      riskType: b.riskType,
      insuranceCompany: b.insuranceCompany,
      insurancePolicyNumber: b.insurancePolicyNumber,
      insurancePolicyDate: isoDate(b.insurancePolicyDate),
      insuredAmountPaise: num(b.insuredAmountPaise),
      remarks: b.remarks,
      hideAmounts: b.hideAmounts,
      quotation: b.quotation ? { ...b.quotation, lineId: b.quotationLineId } : null,
      gstRateBps: b.gstRateBps,
      totals: {
        taxType: b.taxType,
        placeOfSupply: b.placeOfSupply,
        freightPaise: b.freightPaise,
        chargesTotalPaise: b.chargesTotalPaise,
        subtotalPaise: b.subtotalPaise,
        cgstPaise: b.cgstPaise,
        sgstPaise: b.sgstPaise,
        utgstPaise: b.utgstPaise,
        igstPaise: b.igstPaise,
        totalTaxPaise: b.totalTaxPaise,
        roundOffPaise: b.roundOffPaise,
        grandTotalPaise: b.grandTotalPaise,
        advancePaise: b.advancePaise,
        // As issued; credit and debit notes are added in outstandingPaise.
        balancePaise: b.balancePaise - b.notesPaise,
      },
      cancelledAt: b.cancelledAt?.toISOString() ?? null,
      cancelReason: b.cancelReason,
      load: b.load,
      hub:
        b.hubDispatch && b.hubDispatch.status !== 'CANCELLED'
          ? {
              dispatchId: b.hubDispatch.id,
              dispatchNumber: b.hubDispatch.number,
              hubName: b.hubDispatch.hub.name,
              sentOn: b.hubDispatch.sentOn.toISOString().slice(0, 10),
              receivedAt:
                b.hubItems
                  .find((i) => i.dispatchId === b.hubDispatch?.id)
                  ?.receivedAt?.toISOString() ?? null,
            }
          : null,
      ewayUpdatedAt: b.ewayUpdatedAt?.toISOString() ?? null,
      collectedPaise: b.collectedPaise,
      customFields: storedValues(b.customFields),
      outstandingPaise: outstandingPaise(b),
      notesPaise: b.notesPaise,
      delivery: {
        deliveredAt: b.deliveredAt?.toISOString() ?? null,
        receiverName: b.receiverName,
        receiverMobile: b.receiverMobile,
        deliveryNote: b.deliveryNote,
        deliveredWithBalanceDue: b.deliveredWithBalanceDue,
        podRequired: b.destinationStation?.podRequired ?? false,
        podPhotos: b._count.photos,
        otpRequired: resolveNotificationSettings(profile.notificationSettings).deliveryOtp,
        otpSentAt: b.deliveryOtpSentAt?.toISOString() ?? null,
      },
      warnings,
    };
  }
}

/** The fields an audit entry compares when a bilty is edited. */
function summary(b: BiltyRow) {
  return {
    route: `${b.originCity} → ${b.destinationCity}`,
    consignor: b.consignorName,
    consignee: b.consigneeName,
    packages: b.packages,
    chargeableWeightGrams: b.chargeableWeightGrams,
    rateBasis: b.rateBasis,
    ratePerKgPaise: b.ratePerKgPaise,
    fixedAmountPaise: b.fixedAmountPaise,
    charges: b.charges.map((c) => `${c.name}: ${c.amountPaise}`),
    paymentType: b.paymentType,
    taxType: b.taxType,
    grandTotalPaise: b.grandTotalPaise,
    vehicleNumber: b.vehicleNumber,
  };
}
