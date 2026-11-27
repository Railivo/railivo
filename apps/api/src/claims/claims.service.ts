import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  billedPartyRole,
  type ClaimDto,
  type ClaimInput,
  type ClaimInvestigateInput,
  type ClaimKind,
  type ClaimRaisedBy,
  type ClaimRejectInput,
  type ClaimSettleInput,
  type ClaimStatus,
  canMoveClaim,
  claimClosedText,
  financialYear,
  formatInr,
  indianMobile,
  mobilesMatch,
  noteTaxableForTotal,
  type PortalClaimDto,
  type PublicClaimDto,
  type PublicClaimInput,
  resolveNotificationSettings,
  toPortalClaim,
  toPublicClaim,
} from '@railivo/shared';
import { branchScope } from '../access/access.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { Prisma } from '../generated/prisma/client';
import { NotesService } from '../invoices/notes.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

type Db = Prisma.TransactionClient | PrismaService;

const claimInclude = {
  bilty: { select: { id: true, number: true } },
  party: { select: { id: true, name: true } },
} satisfies Prisma.ClaimInclude;
type ClaimRow = Prisma.ClaimGetPayload<{ include: typeof claimInclude }>;

/**
 * Claims for damage, shortage or loss (docs/PLAN.md 5.7, decision 0051). Raised by the customer
 * from their portal or by the office; settled with an amount or rejected with a reason.
 */
@Injectable()
export class ClaimsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly notes: NotesService,
  ) {}

  /** Claims the office user may see: those on bilties of their branches. */
  async list(user: CurrentUserContext, status?: ClaimStatus): Promise<ClaimDto[]> {
    const rows = await this.prisma.claim.findMany({
      where: { ...this.visible(user), ...(status ? { status } : {}) },
      include: claimInclude,
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    return rows.map(toDto);
  }

  async get(user: CurrentUserContext, id: string): Promise<ClaimDto> {
    return toDto(await this.find(this.prisma, user, id));
  }

  forBilty(user: CurrentUserContext, biltyId: string): Promise<ClaimDto[]> {
    return this.prisma.claim
      .findMany({
        where: { ...this.visible(user), biltyId },
        include: claimInclude,
        orderBy: { createdAt: 'desc' },
      })
      .then((rows) => rows.map(toDto));
  }

  /** How many wait for the office (open or being looked into), for the menu badge. */
  openCount(user: CurrentUserContext): Promise<number> {
    return this.prisma.claim.count({
      where: { ...this.visible(user), status: { in: ['OPEN', 'INVESTIGATING'] } },
    });
  }

  /** The office raises a claim for the customer. */
  async create(user: CurrentUserContext, input: ClaimInput): Promise<ClaimDto> {
    const bilty = await this.prisma.bilty.findFirst({
      where: { id: input.biltyId, tenantId: user.tenantId, ...branchScope(user.branchIds) },
      select: {
        id: true,
        number: true,
        paymentType: true,
        billTo: true,
        consignorPartyId: true,
        consigneePartyId: true,
      },
    });
    if (!bilty) throw new NotFoundException('Bilty not found');
    const billed =
      billedPartyRole(bilty.paymentType, bilty.billTo) === 'CONSIGNOR'
        ? (bilty.consignorPartyId ?? bilty.consigneePartyId)
        : (bilty.consigneePartyId ?? bilty.consignorPartyId);
    const id = await this.insert(await this.actor(user), input, {
      raisedBy: 'OFFICE',
      partyId: billed,
      biltyNumber: bilty.number,
    });
    return this.get(user, id);
  }

  /** The customer raises a claim on one of their own shipments, from their portal. */
  async createFromPortal(
    user: CurrentUserContext,
    partyId: string,
    input: ClaimInput,
  ): Promise<PortalClaimDto> {
    const bilty = await this.prisma.bilty.findFirst({
      where: {
        id: input.biltyId,
        tenantId: user.tenantId,
        status: { not: 'CANCELLED' },
        OR: [{ consignorPartyId: partyId }, { consigneePartyId: partyId }],
      },
      select: { id: true, number: true },
    });
    if (!bilty) throw new NotFoundException('Shipment not found');
    const open = await this.prisma.claim.count({
      where: {
        tenantId: user.tenantId,
        biltyId: bilty.id,
        partyId,
        status: { in: ['OPEN', 'INVESTIGATING'] },
      },
    });
    if (open) {
      throw new BadRequestException(
        'You already have an open claim on this shipment. The office will be in touch.',
      );
    }
    const id = await this.insert(await this.actor(user), input, {
      raisedBy: 'CUSTOMER',
      partyId,
      biltyNumber: bilty.number,
    });
    const [claim] = await this.forParty(user.tenantId, partyId, id);
    return claim as PortalClaimDto;
  }

  /** The customer's own claims, newest first, without the office's notes. */
  async forParty(tenantId: string, partyId: string, onlyId?: string): Promise<PortalClaimDto[]> {
    const rows = await this.prisma.claim.findMany({
      where: { tenantId, partyId, ...(onlyId ? { id: onlyId } : {}) },
      include: claimInclude,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => toPortalClaim(toDto(r)));
  }

  async investigate(
    user: CurrentUserContext,
    id: string,
    input: ClaimInvestigateInput,
  ): Promise<ClaimDto> {
    return this.move(user, id, 'INVESTIGATING', { investigationNote: input.note ?? null }, {});
  }

  /**
   * Settles the claim and, unless told not to, issues a credit note on the bilty for the amount,
   * GST included (decision 0060). Both happen together or neither does.
   */
  async settle(user: CurrentUserContext, id: string, input: ClaimSettleInput): Promise<ClaimDto> {
    const withNote = input.creditNote && input.settledPaise > 0;
    return this.move(
      user,
      id,
      'SETTLED',
      { settledPaise: input.settledPaise, resolution: input.note },
      { settledPaise: input.settledPaise, creditNote: withNote },
      withNote ? (tx, claim) => this.creditFor(tx, user, claim, input) : undefined,
    );
  }

  /** The credit note for a settled claim: its total, with GST, is the settled amount. */
  private async creditFor(
    tx: Prisma.TransactionClient,
    user: CurrentUserContext,
    claim: ClaimRow,
    input: ClaimSettleInput,
  ) {
    const bilty = await tx.bilty.findFirstOrThrow({
      where: { id: claim.bilty.id, tenantId: user.tenantId },
      select: {
        number: true,
        gstRateBps: true,
        branchStateCode: true,
        placeOfSupply: true,
        grandTotalPaise: true,
        notesPaise: true,
      },
    });
    const most = bilty.grandTotalPaise + bilty.notesPaise;
    if (input.settledPaise > most) {
      throw new BadRequestException(
        `A credit note on ${bilty.number} can be at most ${formatInr(most)}, what was charged on it. Settle up to that with a credit note, or untick "Issue a credit note" and pay the amount separately.`,
      );
    }
    const taxablePaise = noteTaxableForTotal({
      totalPaise: input.settledPaise,
      gstRateBps: bilty.gstRateBps,
      supplierStateCode: bilty.branchStateCode,
      placeOfSupply: bilty.placeOfSupply,
    });
    if (taxablePaise < 1)
      throw new BadRequestException('The amount is too small for a credit note');
    const note = await this.notes.createIn(tx, user, {
      biltyId: claim.bilty.id,
      kind: 'CREDIT',
      noteDate: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
      taxablePaise,
      reason: `Claim ${claim.number}: ${input.note}`.slice(0, 300),
    });
    await tx.claim.update({
      where: { id: claim.id },
      data: { creditNoteId: note.id, creditNoteNumber: note.number },
    });
  }

  async reject(user: CurrentUserContext, id: string, input: ClaimRejectInput): Promise<ClaimDto> {
    return this.move(user, id, 'REJECTED', { resolution: input.reason }, {});
  }

  private async move(
    user: CurrentUserContext,
    id: string,
    to: ClaimStatus,
    data: Prisma.ClaimUpdateInput,
    auditData: Record<string, unknown>,
    /** More to do in the same transaction once the claim has moved. */
    then?: (tx: Prisma.TransactionClient, claim: ClaimRow) => Promise<void>,
  ): Promise<ClaimDto> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, user, id);
      if (!canMoveClaim(before.status as ClaimStatus, to)) {
        throw new BadRequestException(
          before.status === 'SETTLED' || before.status === 'REJECTED'
            ? 'This claim is already closed'
            : 'A claim can’t move that way',
        );
      }
      const final = to === 'SETTLED' || to === 'REJECTED';
      // Only moves from the status read above, so two people closing it at once can't both win.
      const { count } = await tx.claim.updateMany({
        where: { id, tenantId: user.tenantId, status: before.status },
        data: {
          ...(data as Prisma.ClaimUpdateManyMutationInput),
          status: to,
          ...(final ? { resolvedAt: new Date(), resolvedByName: await this.me(tx, user) } : {}),
        },
      });
      if (!count) throw new BadRequestException('Someone else just changed this claim');
      if (then) await then(tx, before);
      if (final) await this.tellCustomer(tx, user.tenantId, before, to, data);
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: `claim.${to.toLowerCase()}`,
          entityType: 'Claim',
          entityId: id,
          data: toJson({ number: before.number, from: before.status, to, ...auditData }),
        },
        tx,
      );
    });
    return this.get(user, id);
  }

  /**
   * The customer hears that their claim is closed (decision 0053), when messages are on and their
   * customer record has a mobile. Queued with the close, so a refused close sends nothing.
   */
  private async tellCustomer(
    tx: Prisma.TransactionClient,
    tenantId: string,
    claim: ClaimRow,
    to: ClaimStatus,
    data: Prisma.ClaimUpdateInput,
  ) {
    if (!claim.partyId) return;
    const party = await tx.party.findFirst({
      where: { id: claim.partyId, tenantId },
      select: { mobile: true },
    });
    const mobile = indianMobile(party?.mobile);
    if (!mobile) return;
    const profile = await this.settings.ensureDefaults(tenantId, tx);
    const settings = resolveNotificationSettings(profile.notificationSettings);
    if (!settings.enabled) return;
    await this.notifications.queuePartner(tx, {
      tenantId,
      recipient: 'CUSTOMER',
      mobile,
      event: to === 'SETTLED' ? 'CLAIM_SETTLED' : 'CLAIM_REJECTED',
      language: settings.language,
      body: claimClosedText(settings.language, {
        company: profile.brandName ?? profile.legalName,
        number: claim.number,
        bilty: claim.bilty.number,
        settled: to === 'SETTLED' ? formatInr(Number(data.settledPaise ?? 0)) : null,
        note: String(data.resolution ?? ''),
        phone: profile.phone,
      }),
      dedupeKey: `claim:${claim.id}:${to}`,
    });
  }

  /** Numbers and saves a new claim, retrying once if two take the same number. */
  /**
   * A complaint from the tracking page, without logging in (decision 0063): whoever has the bilty
   * number and the sender's or receiver's mobile. One open complaint per bilty.
   */
  async createFromTracking(tenantId: string, input: PublicClaimInput): Promise<PublicClaimDto> {
    const bilty = await this.prisma.bilty.findFirst({
      where: { tenantId, number: input.number, status: { not: 'CANCELLED' } },
      select: {
        id: true,
        number: true,
        paymentType: true,
        billTo: true,
        consignorMobile: true,
        consigneeMobile: true,
        consignorPartyId: true,
        consigneePartyId: true,
      },
    });
    const sender = bilty && mobilesMatch(bilty.consignorMobile, input.mobile);
    const receiver = bilty && mobilesMatch(bilty.consigneeMobile, input.mobile);
    if (!bilty || !(sender || receiver)) {
      throw new NotFoundException(
        'No bilty matches that number and mobile. Check both, or call the office.',
      );
    }
    const open = await this.prisma.claim.findFirst({
      where: { tenantId, biltyId: bilty.id, status: { in: ['OPEN', 'INVESTIGATING'] } },
      select: { number: true },
    });
    if (open) {
      throw new BadRequestException(
        `There is already an open complaint on this parcel (${open.number}). The office will be in touch.`,
      );
    }
    // The customer record of whoever is complaining, or else the one billed.
    const billedIsSender = billedPartyRole(bilty.paymentType, bilty.billTo) === 'CONSIGNOR';
    const partyId =
      (sender ? bilty.consignorPartyId : null) ??
      (receiver ? bilty.consigneePartyId : null) ??
      (billedIsSender ? bilty.consignorPartyId : bilty.consigneePartyId);
    const id = await this.insert(
      { tenantId, userId: null, name: `${input.name ?? 'Customer'} (tracking page)` },
      {
        biltyId: bilty.id,
        kind: input.kind,
        description: input.description,
        claimedPaise: input.claimedPaise,
      },
      { raisedBy: 'CUSTOMER', partyId, biltyNumber: bilty.number },
    );
    return toPublicClaim(await this.prisma.claim.findUniqueOrThrow({ where: { id } }));
  }

  /** Complaints on a bilty as the tracking page shows them. */
  async forTracking(tenantId: string, biltyId: string): Promise<PublicClaimDto[]> {
    const rows = await this.prisma.claim.findMany({
      where: { tenantId, biltyId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    return rows.map(toPublicClaim);
  }

  private async insert(
    actor: { tenantId: string; userId: string | null; name: string | null },
    input: ClaimInput,
    from: { raisedBy: ClaimRaisedBy; partyId: string | null; biltyNumber: string },
  ): Promise<string> {
    const user = actor;
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const profile = await this.settings.ensureDefaults(user.tenantId, tx);
          const fy = financialYear(new Date());
          const seq = await tx.claimSequence.upsert({
            where: { tenantId_fy: { tenantId: user.tenantId, fy } },
            create: { tenantId: user.tenantId, fy, lastSeq: 1 },
            update: { lastSeq: { increment: 1 } },
          });
          const number = `${profile.tenantCode}/CLM/${fy}/${String(seq.lastSeq).padStart(4, '0')}`;
          const row = await tx.claim.create({
            data: {
              tenantId: user.tenantId,
              fy,
              seq: seq.lastSeq,
              number,
              biltyId: input.biltyId,
              partyId: from.partyId,
              kind: input.kind,
              description: input.description,
              claimedPaise: input.claimedPaise ?? null,
              raisedBy: from.raisedBy,
              createdById: user.userId,
              createdByName: user.name,
            },
          });
          await this.audit.record(
            {
              tenantId: user.tenantId,
              actorUserId: user.userId,
              action: 'claim.raised',
              entityType: 'Claim',
              entityId: row.id,
              data: toJson({
                number,
                bilty: from.biltyNumber,
                kind: input.kind,
                claimedPaise: input.claimedPaise ?? null,
                raisedBy: from.raisedBy,
              }),
            },
            tx,
          );
          return row.id;
        });
      } catch (error) {
        const race =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          String(error.meta?.target ?? error.message).includes('ClaimSequence');
        if (!race || attempt >= 2) throw error;
      }
    }
  }

  private visible(user: CurrentUserContext): Prisma.ClaimWhereInput {
    return {
      tenantId: user.tenantId,
      ...(user.branchIds.length ? { bilty: branchScope(user.branchIds) } : {}),
    };
  }

  private async find(db: Db, user: CurrentUserContext, id: string): Promise<ClaimRow> {
    const row = await db.claim.findFirst({
      where: { id, ...this.visible(user) },
      include: claimInclude,
    });
    if (!row) throw new NotFoundException('Claim not found');
    return row;
  }

  private async actor(user: CurrentUserContext) {
    return { tenantId: user.tenantId, userId: user.userId, name: await this.me(this.prisma, user) };
  }

  private async me(db: Db, user: CurrentUserContext) {
    const me = await db.user.findUnique({ where: { id: user.userId }, select: { name: true } });
    return me?.name ?? null;
  }
}

function toDto(r: ClaimRow): ClaimDto {
  return {
    id: r.id,
    number: r.number,
    bilty: r.bilty,
    party: r.party,
    kind: r.kind as ClaimKind,
    status: r.status as ClaimStatus,
    description: r.description,
    claimedPaise: r.claimedPaise,
    settledPaise: r.settledPaise,
    resolution: r.resolution,
    investigationNote: r.investigationNote,
    raisedBy: r.raisedBy as ClaimRaisedBy,
    raisedByName: r.createdByName,
    createdAt: r.createdAt.toISOString(),
    resolvedAt: r.resolvedAt?.toISOString() ?? null,
    creditNote:
      r.creditNoteId && r.creditNoteNumber
        ? { id: r.creditNoteId, number: r.creditNoteNumber }
        : null,
  };
}
