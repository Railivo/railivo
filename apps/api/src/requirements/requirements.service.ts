import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  calculateFreight,
  canMoveRequirement,
  financialYear,
  indianMobile,
  leaseholderWorkText,
  mobilesMatch,
  type PortalBookAgainDto,
  type PortalBookingInput,
  type PortalRequestDto,
  type PublicBookingDto,
  type PublicBookingInput,
  type PublicQuoteDto,
  type PublicQuoteInput,
  type PublicRequestStatusDto,
  publicRequestMessage,
  type RequirementAssigneeType,
  type RequirementAssignInput,
  type RequirementDto,
  type RequirementHistoryEntry,
  type RequirementInput,
  type RequirementSheetDto,
  type RequirementSource,
  type RequirementStatus,
  requestDeclinedText,
  resolveNotificationSettings,
  type StationRef,
  type TransportMode,
  type WorkResponseInput,
} from '@railivo/shared';
import { assertBranchAllowed } from '../access/access.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { ENV, type Env } from '../config/env';
import { Prisma } from '../generated/prisma/client';
import { stationRefSelect, toStationRef } from '../masters/mappers';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

type Db = Prisma.TransactionClient | PrismaService;
type Row = Prisma.RequirementGetPayload<{
  include: { bilty: { select: { id: true; number: true } } };
}>;

const isoDate = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * Requirements (decision 0036): requests to move goods, before they are bilties. The office
 * hears of every one first and assigns it to a leaseholder or agent; it ends as a bilty or is
 * declined. Branch-limited people see their branches' requirements and those not yet routed.
 */
@Injectable()
export class RequirementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async list(
    user: CurrentUserContext,
    status?: RequirementStatus,
    filter: { search?: string; source?: RequirementSource } = {},
  ): Promise<RequirementDto[]> {
    const term = filter.search?.trim();
    // A mobile typed with spaces or +91 still finds the request.
    const digits = term?.replace(/\D/g, '').slice(-10);
    const rows = await this.prisma.requirement.findMany({
      where: {
        AND: [
          this.visible(user),
          status ? { status } : {},
          filter.source ? { source: filter.source } : {},
          term
            ? {
                OR: [
                  { number: { contains: term, mode: 'insensitive' } },
                  { customerName: { contains: term, mode: 'insensitive' } },
                  { receiverName: { contains: term, mode: 'insensitive' } },
                  { goods: { contains: term, mode: 'insensitive' } },
                  ...(digits && digits.length >= 6
                    ? [{ customerMobile: { contains: digits } }]
                    : []),
                ],
              }
            : {},
        ],
      },
      include: { bilty: { select: { id: true, number: true } } },
      orderBy: { createdAt: status === 'NEW' ? 'asc' : 'desc' },
      take: 300,
    });
    return this.toDtos(user.tenantId, rows);
  }

  /**
   * Everything that happened to a requirement, oldest first, from the audit log (decision 0048):
   * who took it down, gave it to whom, their answer, links sent, booking or decline.
   */
  async history(user: CurrentUserContext, id: string): Promise<RequirementHistoryEntry[]> {
    await this.find(this.prisma, user, id);
    const rows = await this.prisma.auditLog.findMany({
      where: { tenantId: user.tenantId, entityType: 'Requirement', entityId: id },
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    return rows.map((a) => {
      const d = (a.data ?? {}) as Record<string, unknown>;
      const text = (k: string) => (typeof d[k] === 'string' && d[k] ? String(d[k]) : null);
      const what: Record<string, string> = {
        'requirement.created':
          text('source') === 'WEBSITE'
            ? 'Asked on the website'
            : text('source') === 'PORTAL'
              ? 'Asked in the customer portal'
              : 'Taken down',
        'requirement.updated': 'Details changed',
        'requirement.assigned': text('from')
          ? `Moved from ${text('from')} to ${text('to')}`
          : `Given to ${text('to') ?? 'someone'}${d.shareContact ? ', with the customer shown' : ''}`,
        'requirement.released': 'Taken back',
        'requirement.accepted': `Accepted${text('note') ? `: ${text('note')}` : ''}`,
        'requirement.given_back': `Given back: ${text('note') ?? ''}`,
        'requirement.declined': `Declined: ${text('reason') ?? ''}`,
        'requirement.reopened': 'Reopened',
        'requirement.booked': `Booked as bilty ${text('bilty') ?? ''}`,
        'share_link.created': 'Private link made to send',
        'share_link.revoked': 'Private link withdrawn',
      };
      // Answers come from the leaseholder's or agent's own login.
      const who =
        text('by') && (a.action === 'requirement.accepted' || a.action === 'requirement.given_back')
          ? (text('by') as string)
          : (a.actor?.name ?? 'Website');
      return { at: a.createdAt.toISOString(), who, what: what[a.action] ?? a.action };
    });
  }

  async newCount(user: CurrentUserContext): Promise<{ count: number }> {
    const count = await this.prisma.requirement.count({
      where: { ...this.visible(user), status: 'NEW' },
    });
    return { count };
  }

  async get(user: CurrentUserContext, id: string, db: Db = this.prisma): Promise<RequirementDto> {
    const row = await db.requirement.findFirst({
      where: { id, ...this.visible(user) },
      include: { bilty: { select: { id: true, number: true } } },
    });
    if (!row) throw new NotFoundException('Requirement not found');
    const [dto] = await this.toDtos(user.tenantId, [row], db);
    return dto as RequirementDto;
  }

  async create(user: CurrentUserContext, input: RequirementInput): Promise<RequirementDto> {
    const { id } = await this.insert(user.tenantId, async (tx) => {
      await this.assertRefs(tx, user, input);
      return {
        data: {
          ...this.data(input),
          partyId: input.partyId ?? null,
          createdById: user.userId,
          createdByName: await this.me(tx, user),
        },
        actorUserId: user.userId,
      };
    });
    return this.get(user, id);
  }

  /**
   * A booking request from the public website (decision 0037). It lands as New for the office,
   * like any other requirement; nobody outside the office sees it until it is assigned.
   */
  async createFromWebsite(tenantId: string, input: PublicBookingInput): Promise<PublicBookingDto> {
    const { number } = await this.request(tenantId, input, {
      source: 'WEBSITE',
      name: input.name,
      mobile: input.mobile,
      email: input.email,
      partyId: null,
      userId: null,
      createdByName: 'Website',
    });
    return { number };
  }

  /**
   * A request from a signed-in customer's portal (decision 0039): who sends it comes from their
   * customer record, and it lands with the office as New like any other.
   */
  async createFromPortal(
    user: CurrentUserContext,
    party: { id: string; name: string; mobile: string | null; email: string | null },
    input: PortalBookingInput,
  ): Promise<PortalRequestDto> {
    const me = await this.me(this.prisma, user);
    const { id } = await this.request(user.tenantId, input, {
      source: 'PORTAL',
      name: party.name,
      mobile: party.mobile ?? undefined,
      email: party.email ?? undefined,
      partyId: party.id,
      userId: user.userId,
      createdByName: me ? `${me} (customer)` : 'Customer portal',
    });
    const [dto] = await this.forParty(user.tenantId, party.id, id);
    return dto as PortalRequestDto;
  }

  /**
   * Many requests from one portal file (decision 0055). Every station is checked first, so a bad
   * row refuses the file before any request is made; then each becomes its own request.
   */
  async createManyFromPortal(
    user: CurrentUserContext,
    party: { id: string; name: string; mobile: string | null; email: string | null },
    rows: PortalBookingInput[],
  ): Promise<PortalRequestDto[]> {
    const ids = new Set(rows.flatMap((r) => [r.originStationId, r.destinationStationId]));
    const found = await this.prisma.station.count({
      where: { tenantId: user.tenantId, isActive: true, id: { in: [...ids] } },
    });
    if (found !== ids.size)
      throw new BadRequestException('A station in the file is not one we serve');
    const made: PortalRequestDto[] = [];
    for (const row of rows) made.push(await this.createFromPortal(user, party, row));
    return made;
  }

  /** A customer's own requests, newest first, in words they understand. */
  /** One of the customer's own requests, to book the same again (decision 0047). */
  async bookAgain(tenantId: string, partyId: string, id: string): Promise<PortalBookAgainDto> {
    const r = await this.prisma.requirement.findFirst({ where: { id, tenantId, partyId } });
    if (!r) throw new NotFoundException('Request not found');
    return {
      originStationId: r.originStationId,
      destinationStationId: r.destinationStationId,
      packages: r.packages,
      weightGrams: r.weightGrams,
      goods: r.goods,
      declaredValuePaise: r.declaredValuePaise == null ? null : Number(r.declaredValuePaise),
      pickup: r.pickup,
      pickupAddress: r.pickupAddress,
      pickupPincode: r.pickupPincode,
      receiverName: r.receiverName,
      receiverMobile: r.receiverMobile,
    };
  }

  /** For the office: a customer's portal requests, within the user's branches. */
  forPartyAsOffice(user: CurrentUserContext, partyId: string): Promise<PortalRequestDto[]> {
    return this.forParty(user.tenantId, partyId, undefined, this.visible(user));
  }

  async forParty(
    tenantId: string,
    partyId: string,
    onlyId?: string,
    scope: Prisma.RequirementWhereInput = {},
  ): Promise<PortalRequestDto[]> {
    const rows = await this.prisma.requirement.findMany({
      where: { AND: [scope, { tenantId, partyId, ...(onlyId ? { id: onlyId } : {}) }] },
      include: { bilty: { select: { id: true, number: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const stations = await this.stations(
      this.prisma,
      rows.flatMap((r) => [r.originStationId, r.destinationStationId]),
    );
    return rows.map((r) => {
      const status = r.status as RequirementStatus;
      return {
        id: r.id,
        number: r.number,
        route: this.route(r, stations),
        createdAt: r.createdAt.toISOString(),
        wantedBy: isoDate(r.wantedBy),
        packages: r.packages,
        weightGrams: r.weightGrams,
        goods: r.goods,
        status,
        message: publicRequestMessage(status),
        biltyId: r.bilty?.id ?? null,
        biltyNumber: r.bilty?.number ?? null,
      };
    });
  }

  /** An estimate from the rate master for a station pair; null when there is no rate. */
  async quote(tenantId: string, q: PublicQuoteInput): Promise<PublicQuoteDto> {
    const rate = await this.prisma.rate.findFirst({
      where: {
        tenantId,
        isActive: true,
        originStationId: q.originStationId,
        destinationStationId: q.destinationStationId,
      },
    });
    if (!rate) return { estimate: null };
    const f = calculateFreight({
      weightGrams: q.weightGrams,
      ratePerKgPaise: rate.ratePerKgPaise,
      minChargePaise: rate.minChargePaise,
    });
    return {
      estimate: {
        chargeableKg: f.chargeableKg,
        freightPaise: f.freightPaise,
        minChargeApplied: f.minChargeApplied,
      },
    };
  }

  /** The company's active stations, for choosing where from and to. */
  async activeStations(tenantId: string): Promise<StationRef[]> {
    const rows = await this.prisma.station.findMany({
      where: { tenantId, isActive: true },
      select: stationRefSelect,
      orderBy: { code: 'asc' },
    });
    return rows.map(toStationRef);
  }

  /** A shipment request from outside the office: rail between two active stations. */
  private request(
    tenantId: string,
    input: PortalBookingInput,
    from: {
      source: RequirementSource;
      name: string;
      mobile?: string;
      email?: string;
      partyId: string | null;
      userId: string | null;
      createdByName: string;
    },
  ) {
    return this.insert(tenantId, async (tx) => {
      const ids = [input.originStationId, input.destinationStationId];
      if (
        (await tx.station.count({ where: { tenantId, isActive: true, id: { in: ids } } })) !== 2
      ) {
        throw new BadRequestException('Choose stations from the list');
      }
      return {
        data: {
          ...this.data({
            source: from.source,
            mode: 'RAIL',
            originStationId: input.originStationId,
            destinationStationId: input.destinationStationId,
            customerName: from.name,
            customerMobile: from.mobile,
            customerEmail: from.email,
            packages: input.packages,
            weightGrams: input.weightGrams,
            goods: input.goods,
            declaredValuePaise: input.declaredValuePaise,
            pickup: input.pickup,
            pickupAddress: input.pickupAddress,
            pickupPincode: input.pickupPincode,
            receiverName: input.receiverName,
            receiverMobile: input.receiverMobile,
            wantedBy: input.wantedBy,
            notes: input.notes,
          }),
          partyId: from.partyId,
          ...(from.userId ? { createdById: from.userId } : {}),
          createdByName: from.createdByName,
        },
        actorUserId: from.userId,
      };
    });
  }

  /**
   * What a customer may see about their request: found by its number and their mobile, with the
   * same answer whether the number or the mobile is wrong.
   */
  async publicStatus(
    tenantId: string,
    number: string,
    mobile: string,
  ): Promise<PublicRequestStatusDto | null> {
    const r = await this.prisma.requirement.findFirst({
      where: { tenantId, number },
      include: { bilty: { select: { number: true } } },
    });
    if (!r || !mobilesMatch(r.customerMobile, mobile)) return null;
    const stations = await this.stations(this.prisma, [r.originStationId, r.destinationStationId]);
    const status = r.status as RequirementStatus;
    return {
      number: r.number,
      route: this.route(r, stations),
      status,
      message: publicRequestMessage(status),
      biltyNumber: r.bilty?.number ?? null,
    };
  }

  /** Numbers and saves a new requirement, retrying once if two take the same number. */
  private async insert(
    tenantId: string,
    prepare: (tx: Prisma.TransactionClient) => Promise<{
      data: ReturnType<RequirementsService['data']> & {
        createdById?: string;
        createdByName: string | null;
        partyId?: string | null;
      };
      actorUserId: string | null;
    }>,
  ): Promise<{ id: string; number: string }> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const { data, actorUserId } = await prepare(tx);
          const profile = await this.settings.ensureDefaults(tenantId, tx);
          const fy = financialYear(new Date());
          const seq = await tx.requirementSequence.upsert({
            where: { tenantId_fy: { tenantId, fy } },
            create: { tenantId, fy, lastSeq: 1 },
            update: { lastSeq: { increment: 1 } },
          });
          const number = `${profile.tenantCode}/REQ/${fy}/${String(seq.lastSeq).padStart(4, '0')}`;
          const row = await tx.requirement.create({
            data: { tenantId, fy, seq: seq.lastSeq, number, ...data },
          });
          await this.audit.record(
            {
              tenantId,
              actorUserId,
              action: 'requirement.created',
              entityType: 'Requirement',
              entityId: row.id,
              data: toJson({ number, source: data.source }),
            },
            tx,
          );
          return { id: row.id, number };
        });
      } catch (error) {
        const race =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          String(error.meta?.target ?? error.message).includes('RequirementSequence');
        if (!race || attempt >= 2) throw error;
      }
    }
  }

  async update(
    user: CurrentUserContext,
    id: string,
    input: RequirementInput,
  ): Promise<RequirementDto> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, user, id);
      if (before.status === 'BOOKED' || before.status === 'DECLINED') {
        throw new BadRequestException('A booked or declined requirement can’t be changed');
      }
      await this.assertRefs(tx, user, input);
      await tx.requirement.update({
        where: { id },
        data: {
          ...this.data(input),
          ...(input.partyId !== undefined ? { partyId: input.partyId } : {}),
        },
      });
      await this.record(tx, user, 'requirement.updated', id, { number: before.number });
    });
    return this.get(user, id);
  }

  /** Gives it to a leaseholder or agent; assigning again moves it to someone else. */
  async assign(
    user: CurrentUserContext,
    id: string,
    input: RequirementAssignInput,
  ): Promise<RequirementDto> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, user, id);
      this.assertMove(before.status as RequirementStatus, 'ASSIGNED');
      const assignee = await this.assignee(tx, user.tenantId, input.assigneeType, input.assigneeId);
      const assignedAt = new Date();
      await tx.requirement.update({
        where: { id },
        data: {
          status: 'ASSIGNED',
          assigneeType: input.assigneeType,
          assigneeId: assignee.id,
          assigneeName: assignee.name,
          assignedAt,
          assignedByName: await this.me(tx, user),
          shareContact: input.shareContact,
          assignNote: input.note ?? null,
          assigneeResponse: null,
          respondedAt: null,
          responseNote: null,
        },
      });
      await this.record(tx, user, 'requirement.assigned', id, {
        number: before.number,
        from: before.assigneeName,
        to: assignee.name,
        type: input.assigneeType,
        shareContact: input.shareContact,
      });
      await this.tellAssignee(tx, user.tenantId, before, input.assigneeType, assignee, assignedAt);
    });
    return this.get(user, id);
  }

  /**
   * A message to the leaseholder or agent that work was given to them (decisions 0043, 0044):
   * only when the company has messages on and they have a mobile; never any customer detail. Once
   * per assignment.
   */
  private async tellAssignee(
    tx: Prisma.TransactionClient,
    tenantId: string,
    r: {
      id: string;
      number: string;
      originStationId: string | null;
      destinationStationId: string | null;
      originCity: string | null;
      destinationCity: string | null;
      wantedBy: Date | null;
    },
    type: RequirementAssigneeType,
    assignee: { name: string; phone: string | null },
    assignedAt: Date,
  ) {
    const mobile = indianMobile(assignee.phone);
    if (!mobile) return;
    const profile = await this.settings.ensureDefaults(tenantId, tx);
    const settings = resolveNotificationSettings(profile.notificationSettings);
    if (!settings.enabled) return;
    const stations = await this.stations(tx, [r.originStationId, r.destinationStationId]);
    const web = this.env.PUBLIC_WEB_URL?.replace(/\/$/, '');
    await this.notifications.queuePartner(tx, {
      tenantId,
      recipient: type,
      mobile,
      event: type === 'LEASEHOLDER' ? 'LEASEHOLDER_WORK' : 'AGENT_WORK',
      language: settings.language,
      body: leaseholderWorkText(settings.language, {
        company: profile.brandName ?? profile.legalName,
        number: r.number,
        route: this.route(r, stations),
        wantedBy: r.wantedBy
          ? r.wantedBy.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
          : null,
        link: web ? `${web}${type === 'LEASEHOLDER' ? '/leaseholder' : '/agent/work'}` : null,
      }),
      dedupeKey: `work:${r.id}:${assignedAt.getTime()}`,
    });
  }

  /** Takes it back from the assignee, to give to someone else later. */
  async release(user: CurrentUserContext, id: string): Promise<RequirementDto> {
    return this.move(user, id, 'NEW', 'requirement.released', {
      assigneeType: null,
      assigneeId: null,
      assigneeName: null,
      assignedAt: null,
      assignedByName: null,
      shareContact: false,
      assignNote: null,
      assigneeResponse: null,
      respondedAt: null,
    });
  }

  /**
   * A leaseholder's answer from their login (decision 0042). Accepting keeps it with them, marked
   * accepted. Declining hands it back to the office as New, with their reason, so the
   * "New requirements" task brings it up again. Only the current assignee can answer.
   */
  async respond(
    user: CurrentUserContext,
    assignee: { type: RequirementAssigneeType; id: string; name: string },
    id: string,
    input: WorkResponseInput,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const where = {
        id,
        tenantId: user.tenantId,
        status: 'ASSIGNED',
        assigneeType: assignee.type,
        assigneeId: assignee.id,
      };
      const r = await tx.requirement.findFirst({ where });
      if (!r) throw new NotFoundException('This work is no longer given to you');
      const now = new Date();
      const { count } = await tx.requirement.updateMany({
        where,
        data: input.accept
          ? { assigneeResponse: 'ACCEPTED', respondedAt: now, responseNote: input.note ?? null }
          : {
              status: 'NEW',
              assigneeType: null,
              assigneeId: null,
              assigneeName: null,
              assignedAt: null,
              assignedByName: null,
              shareContact: false,
              assignNote: null,
              assigneeResponse: null,
              respondedAt: now,
              responseNote: `Given back by ${assignee.name}: ${input.note}`,
            },
      });
      if (count !== 1) throw new BadRequestException('Someone else changed it; reload the page');
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: input.accept ? 'requirement.accepted' : 'requirement.given_back',
          entityType: 'Requirement',
          entityId: id,
          data: toJson({ number: r.number, by: assignee.name, note: input.note ?? null }),
        },
        tx,
      );
    });
  }

  async decline(user: CurrentUserContext, id: string, reason: string): Promise<RequirementDto> {
    const declined = await this.move(user, id, 'DECLINED', 'requirement.declined', {
      declineReason: reason,
    });
    await this.tellCustomerDeclined(user.tenantId, declined);
    return declined;
  }

  /**
   * A customer who asked on the website or in their portal hears that it couldn't be taken
   * (decision 0045), without the office's reason. Only when messages are on and they gave a
   * mobile; once per decline.
   */
  private async tellCustomerDeclined(tenantId: string, r: RequirementDto) {
    if (r.source !== 'WEBSITE' && r.source !== 'PORTAL') return;
    const mobile = indianMobile(r.customerMobile);
    if (!mobile) return;
    const profile = await this.settings.ensureDefaults(tenantId);
    const settings = resolveNotificationSettings(profile.notificationSettings);
    if (!settings.enabled) return;
    await this.prisma.$transaction((tx) =>
      this.notifications.queuePartner(tx, {
        tenantId,
        recipient: 'CUSTOMER',
        mobile,
        event: 'REQUEST_DECLINED',
        language: settings.language,
        body: requestDeclinedText(settings.language, {
          company: profile.brandName ?? profile.legalName,
          number: r.number,
          route: r.route,
          phone: profile.phone,
        }),
        dedupeKey: `declined:${r.id}:${Date.now()}`,
      }),
    );
  }

  async reopen(user: CurrentUserContext, id: string): Promise<RequirementDto> {
    return this.move(user, id, 'NEW', 'requirement.reopened', { declineReason: null });
  }

  /**
   * Inside a bilty's creation: the requirement it was made from is booked. Only once, even if
   * two bilties are made from it at the same moment.
   */
  async markBooked(
    tx: Prisma.TransactionClient,
    user: CurrentUserContext,
    id: string,
    bilty: { id: string; number: string },
  ): Promise<void> {
    const before = await this.find(tx, user, id);
    this.assertMove(before.status as RequirementStatus, 'BOOKED');
    const { count } = await tx.requirement.updateMany({
      where: { id, status: { in: ['NEW', 'ASSIGNED'] }, biltyId: null },
      data: { status: 'BOOKED', biltyId: bilty.id, bookedAt: new Date() },
    });
    if (count !== 1) throw new BadRequestException('This requirement is already booked');
    await this.record(tx, user, 'requirement.booked', id, {
      number: before.number,
      bilty: bilty.number,
    });
  }

  /** What the assignee's private link shows; the customer only when the office chose to share. */
  async sheet(tenantId: string, id: string): Promise<RequirementSheetDto | null> {
    const r = await this.prisma.requirement.findFirst({ where: { id, tenantId } });
    if (r?.status !== 'ASSIGNED' || !r.assigneeName) return null;
    const stations = await this.stations(this.prisma, [r.originStationId, r.destinationStationId]);
    const place = (stationId: string | null, city: string | null) => {
      const st = stations.get(stationId ?? '');
      return st ? `${st.code} · ${st.name}` : (city ?? '');
    };
    return {
      id: r.id,
      number: r.number,
      accepted: r.assigneeResponse === 'ACCEPTED',
      status: r.status as RequirementStatus,
      mode: r.mode as TransportMode,
      route: this.route(r, stations),
      from: place(r.originStationId, r.originCity),
      to: place(r.destinationStationId, r.destinationCity),
      packages: r.packages,
      weightGrams: r.weightGrams,
      goods: r.goods,
      pickup: r.pickup,
      wantedBy: isoDate(r.wantedBy),
      assigneeName: r.assigneeName,
      note: r.assignNote,
      customer: r.shareContact
        ? { name: r.customerName, mobile: r.customerMobile, pickupAddress: r.pickupAddress }
        : null,
    };
  }

  /**
   * Work given to a leaseholder or agent right now, as they see it (decisions 0041, 0044): the
   * customer only where the office chose to share.
   */
  async assignedTo(
    tenantId: string,
    assignee: { type: RequirementAssigneeType; id: string },
  ): Promise<RequirementSheetDto[]> {
    const rows = await this.prisma.requirement.findMany({
      where: { tenantId, status: 'ASSIGNED', assigneeType: assignee.type, assigneeId: assignee.id },
      orderBy: { assignedAt: 'desc' },
      select: { id: true },
      take: 50,
    });
    const sheets = await Promise.all(rows.map((r) => this.sheet(tenantId, r.id)));
    return sheets.filter((s): s is RequirementSheetDto => !!s);
  }

  /** Whether the user may share this requirement (it is assigned and theirs to see). */
  async assertShareable(user: CurrentUserContext, id: string): Promise<void> {
    const r = await this.find(this.prisma, user, id);
    if (r.status !== 'ASSIGNED') {
      throw new BadRequestException('Assign it to a leaseholder or agent first');
    }
  }

  /* ---------- Helpers ---------- */

  private visible(user: CurrentUserContext): Prisma.RequirementWhereInput {
    return {
      tenantId: user.tenantId,
      ...(user.branchIds.length
        ? { OR: [{ branchId: null }, { branchId: { in: user.branchIds } }] }
        : {}),
    };
  }

  private async find(db: Db, user: CurrentUserContext, id: string) {
    const r = await db.requirement.findFirst({ where: { id, ...this.visible(user) } });
    if (!r) throw new NotFoundException('Requirement not found');
    return r;
  }

  private assertMove(from: RequirementStatus, to: RequirementStatus) {
    if (!canMoveRequirement(from, to)) {
      const why: Record<RequirementStatus, string> = {
        NEW: 'This requirement is new',
        ASSIGNED: 'This requirement is assigned',
        BOOKED: 'This requirement is already booked',
        DECLINED: 'This requirement was declined; reopen it first',
      };
      throw new BadRequestException(why[from]);
    }
  }

  private async move(
    user: CurrentUserContext,
    id: string,
    to: RequirementStatus,
    action: string,
    data: Prisma.RequirementUpdateInput,
  ): Promise<RequirementDto> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, user, id);
      this.assertMove(before.status as RequirementStatus, to);
      // Conditional, so two people acting at once can't both move it.
      const { count } = await tx.requirement.updateMany({
        where: { id, status: before.status },
        data: { ...(data as Prisma.RequirementUpdateManyMutationInput), status: to },
      });
      if (count !== 1) throw new BadRequestException('Someone else changed it; reload the page');
      await this.record(tx, user, action, id, {
        number: before.number,
        ...(to === 'DECLINED'
          ? { reason: (data as { declineReason?: string }).declineReason }
          : {}),
      });
    });
    return this.get(user, id);
  }

  private async assignee(
    tx: Prisma.TransactionClient,
    tenantId: string,
    type: RequirementAssigneeType,
    id: string,
  ) {
    const found =
      type === 'LEASEHOLDER'
        ? await tx.leaseholder.findFirst({
            where: { id, tenantId, isActive: true },
            select: { id: true, name: true, phone: true },
          })
        : await tx.agent.findFirst({
            where: { id, tenantId, isActive: true },
            select: { id: true, name: true, phone: true },
          });
    if (!found) {
      throw new NotFoundException(
        type === 'LEASEHOLDER' ? 'Leaseholder not found' : 'Agent not found',
      );
    }
    return found;
  }

  private async assertRefs(
    tx: Prisma.TransactionClient,
    user: CurrentUserContext,
    input: RequirementInput,
  ) {
    if (input.branchId) {
      assertBranchAllowed(user, input.branchId);
      const branch = await tx.branch.findFirst({
        where: { id: input.branchId, tenantId: user.tenantId },
        select: { id: true },
      });
      if (!branch) throw new NotFoundException('Branch not found');
    }
    const ids = [input.originStationId, input.destinationStationId].filter((v): v is string => !!v);
    if (
      ids.length &&
      (await tx.station.count({ where: { tenantId: user.tenantId, id: { in: ids } } })) !==
        new Set(ids).size
    ) {
      throw new NotFoundException('Station not found');
    }
    if (
      input.partyId &&
      !(await tx.party.count({ where: { id: input.partyId, tenantId: user.tenantId } }))
    ) {
      throw new NotFoundException('Customer not found');
    }
  }

  private data(input: RequirementInput) {
    return {
      source: input.source,
      branchId: input.branchId ?? null,
      mode: input.mode,
      originStationId: input.originStationId ?? null,
      destinationStationId: input.destinationStationId ?? null,
      originCity: input.originCity ?? null,
      destinationCity: input.destinationCity ?? null,
      customerName: input.customerName,
      customerMobile: input.customerMobile ?? null,
      customerEmail: input.customerEmail ?? null,
      packages: input.packages ?? null,
      weightGrams: input.weightGrams ?? null,
      goods: input.goods ?? null,
      pickup: input.pickup,
      pickupAddress: input.pickup ? (input.pickupAddress ?? null) : null,
      pickupPincode: input.pickup ? (input.pickupPincode ?? null) : null,
      receiverName: input.receiverName ?? null,
      receiverMobile: input.receiverMobile ?? null,
      declaredValuePaise:
        input.declaredValuePaise == null ? null : BigInt(input.declaredValuePaise),
      wantedBy: input.wantedBy ? new Date(input.wantedBy) : null,
      notes: input.notes ?? null,
    };
  }

  private async me(db: Db, user: CurrentUserContext) {
    const me = await db.user.findUnique({ where: { id: user.userId }, select: { name: true } });
    return me?.name ?? null;
  }

  private record(
    tx: Prisma.TransactionClient,
    user: CurrentUserContext,
    action: string,
    id: string,
    data: Record<string, unknown>,
  ) {
    return this.audit.record(
      {
        tenantId: user.tenantId,
        actorUserId: user.userId,
        action,
        entityType: 'Requirement',
        entityId: id,
        data: toJson(data),
      },
      tx,
    );
  }

  private async stations(db: Db, ids: (string | null)[]) {
    const wanted = ids.filter((v): v is string => !!v);
    const rows = wanted.length
      ? await db.station.findMany({ where: { id: { in: wanted } }, select: stationRefSelect })
      : [];
    return new Map(rows.map((s) => [s.id, toStationRef(s)]));
  }

  private route(
    r: {
      originStationId: string | null;
      destinationStationId: string | null;
      originCity: string | null;
      destinationCity: string | null;
    },
    stations: Map<string, { code: string }>,
  ) {
    const end = (id: string | null, city: string | null) =>
      (id ? stations.get(id)?.code : undefined) ?? city ?? '?';
    return `${end(r.originStationId, r.originCity)} → ${end(r.destinationStationId, r.destinationCity)}`;
  }

  private async toDtos(
    tenantId: string,
    rows: Row[],
    db: Db = this.prisma,
  ): Promise<RequirementDto[]> {
    const stations = await this.stations(
      db,
      rows.flatMap((r) => [r.originStationId, r.destinationStationId]),
    );
    const branchIds = [...new Set(rows.map((r) => r.branchId).filter((v): v is string => !!v))];
    const branches = branchIds.length
      ? await db.branch.findMany({
          where: { tenantId, id: { in: branchIds } },
          select: { id: true, code: true },
        })
      : [];
    const holderIds = rows
      .filter((r) => r.assigneeType === 'LEASEHOLDER')
      .map((r) => r.assigneeId as string);
    const agentIds = rows
      .filter((r) => r.assigneeType === 'AGENT')
      .map((r) => r.assigneeId as string);
    const [holders, agents] = await Promise.all([
      holderIds.length
        ? db.leaseholder.findMany({
            where: { tenantId, id: { in: holderIds } },
            select: { id: true, phone: true },
          })
        : [],
      agentIds.length
        ? db.agent.findMany({
            where: { tenantId, id: { in: agentIds } },
            select: { id: true, phone: true },
          })
        : [],
    ]);
    const phone = new Map([...holders, ...agents].map((x) => [x.id, x.phone]));
    return rows.map((r) => ({
      id: r.id,
      number: r.number,
      source: r.source as RequirementSource,
      status: r.status as RequirementStatus,
      branch: branches.find((b) => b.id === r.branchId) ?? null,
      mode: r.mode as TransportMode,
      originStation: r.originStationId ? (stations.get(r.originStationId) ?? null) : null,
      destinationStation: r.destinationStationId
        ? (stations.get(r.destinationStationId) ?? null)
        : null,
      originCity: r.originCity,
      destinationCity: r.destinationCity,
      route: this.route(r, stations),
      customerName: r.customerName,
      customerMobile: r.customerMobile,
      customerEmail: r.customerEmail,
      partyId: r.partyId,
      packages: r.packages,
      weightGrams: r.weightGrams,
      goods: r.goods,
      pickup: r.pickup,
      pickupAddress: r.pickupAddress,
      pickupPincode: r.pickupPincode,
      receiverName: r.receiverName,
      receiverMobile: r.receiverMobile,
      declaredValuePaise: r.declaredValuePaise == null ? null : Number(r.declaredValuePaise),
      wantedBy: isoDate(r.wantedBy),
      notes: r.notes,
      assignee:
        r.assigneeType && r.assigneeId && r.assigneeName
          ? {
              type: r.assigneeType as RequirementAssigneeType,
              id: r.assigneeId,
              name: r.assigneeName,
              mobile: phone.get(r.assigneeId) ?? null,
            }
          : null,
      assignedAt: r.assignedAt?.toISOString() ?? null,
      assignedByName: r.assignedByName,
      shareContact: r.shareContact,
      assignNote: r.assignNote,
      assigneeResponse: r.assigneeResponse === 'ACCEPTED' ? 'ACCEPTED' : null,
      respondedAt: r.respondedAt?.toISOString() ?? null,
      responseNote: r.responseNote,
      declineReason: r.declineReason,
      bilty: r.bilty,
      bookedAt: r.bookedAt?.toISOString() ?? null,
      createdByName: r.createdByName,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
