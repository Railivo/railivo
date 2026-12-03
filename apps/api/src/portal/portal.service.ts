import { randomInt } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  expectedArrivalFor,
  MAX_PARTY_ADDRESSES,
  type PartyAddressDto,
  type PartyAddressInput,
  type PaymentType,
  type PortalBiltyDto,
  type PortalBiltyRow,
  type PortalBookAgainDto,
  type PortalOverviewDto,
  type PortalStage,
  type PortalUserCreatedDto,
  type PortalUserDto,
  type PortalUserInput,
  portalStage,
  type ShipmentStatus,
  statusesInStage,
} from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { hashPassword } from '../auth/password';
import type { PartyAddress, Prisma, User } from '../generated/prisma/client';
import { rethrowUnique } from '../masters/mappers';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

/** No 0/O, 1/l/I: read over the phone without mistakes. */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function temporaryPassword(length = 12) {
  return Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
}

/** Whose login it is: a customer (portal) or a leaseholder. */
export type LoginOwner = { kind: 'PARTY' | 'LEASEHOLDER'; id: string };

function ownerLink(owner: LoginOwner) {
  return owner.kind === 'PARTY' ? { partyId: owner.id } : { leaseholderId: owner.id };
}

function toPortalUser(u: User): PortalUserDto {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    isActive: u.isActive,
    mustChangePassword: u.mustChangePassword,
    createdAt: u.createdAt.toISOString(),
  };
}

function toAddress(a: PartyAddress): PartyAddressDto {
  return {
    id: a.id,
    label: a.label,
    address: a.address,
    pincode: a.pincode,
    contactName: a.contactName,
    contactMobile: a.contactMobile,
  };
}

const biltySelect = {
  id: true,
  number: true,
  biltyDate: true,
  originCity: true,
  destinationCity: true,
  consignorPartyId: true,
  consigneePartyId: true,
  consignorName: true,
  consigneeName: true,
  packages: true,
  chargeableWeightGrams: true,
  status: true,
  paymentType: true,
  billTo: true,
  balancePaise: true,
  collectedPaise: true,
} satisfies Prisma.BiltySelect;
type BiltyRow = Prisma.BiltyGetPayload<{ select: typeof biltySelect }>;

/**
 * The customer portal (decision 0038). A portal login belongs to one customer record and sees
 * only bilties where that customer is the consignor or consignee, never cancelled ones, and
 * never other customers'. The office decides who gets a login.
 */
@Injectable()
export class PortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /* ---------- Office: logins for a customer ---------- */

  /** Logins of a customer (decision 0038) or a leaseholder (decision 0041). */
  async listUsers(tenantId: string, owner: LoginOwner): Promise<PortalUserDto[]> {
    await this.owner(tenantId, owner);
    const users = await this.prisma.user.findMany({
      where: { tenantId, ...ownerLink(owner) },
      orderBy: { createdAt: 'asc' },
    });
    return users.map(toPortalUser);
  }

  async createUser(
    actor: CurrentUserContext,
    owner: LoginOwner,
    input: PortalUserInput,
  ): Promise<PortalUserCreatedDto> {
    const found = await this.owner(actor.tenantId, owner);
    const password = temporaryPassword();
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            tenantId: actor.tenantId,
            name: input.name,
            email: input.email,
            phone: input.phone ?? null,
            roles: [owner.kind === 'PARTY' ? 'BUSINESS_USER' : 'LEASEHOLDER'],
            ...ownerLink(owner),
            passwordHash: await hashPassword(password),
            mustChangePassword: true,
          },
        });
        await this.record(tx, actor, 'portal_user.created', created.id, {
          [owner.kind === 'PARTY' ? 'party' : 'leaseholder']: found.name,
          email: input.email,
        });
        return created;
      });
      return { user: toPortalUser(user), temporaryPassword: password };
    } catch (error) {
      rethrowUnique(error, 'Someone with this email or phone number already has an account');
    }
  }

  /** A new temporary password; their open sessions end. */
  async resetPassword(actor: CurrentUserContext, id: string): Promise<PortalUserCreatedDto> {
    const password = temporaryPassword();
    const user = await this.prisma.$transaction(async (tx) => {
      await this.portalUser(tx, actor.tenantId, id);
      const updated = await tx.user.update({
        where: { id },
        data: { passwordHash: await hashPassword(password), mustChangePassword: true },
      });
      await this.endSessions(tx, id);
      await this.record(tx, actor, 'portal_user.password_reset', id, {});
      return updated;
    });
    return { user: toPortalUser(user), temporaryPassword: password };
  }

  async setActive(
    actor: CurrentUserContext,
    id: string,
    isActive: boolean,
  ): Promise<PortalUserDto> {
    const user = await this.prisma.$transaction(async (tx) => {
      await this.portalUser(tx, actor.tenantId, id);
      const updated = await tx.user.update({ where: { id }, data: { isActive } });
      if (!isActive) await this.endSessions(tx, id);
      await this.record(
        tx,
        actor,
        isActive ? 'portal_user.enabled' : 'portal_user.disabled',
        id,
        {},
      );
      return updated;
    });
    return toPortalUser(user);
  }

  /* ---------- The customer's own view ---------- */

  async overview(user: CurrentUserContext): Promise<PortalOverviewDto> {
    const party = await this.myParty(user);
    const mine = this.mine(user.tenantId, party.id);
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [rows, openRequests, profile] = await Promise.all([
      this.prisma.bilty.findMany({
        where: { ...mine, status: { not: 'CANCELLED' } },
        select: { ...biltySelect, deliveredAt: true },
      }),
      this.prisma.requirement.count({
        where: { tenantId: user.tenantId, partyId: party.id, status: { in: ['NEW', 'ASSIGNED'] } },
      }),
      this.settings.ensureDefaults(user.tenantId),
    ]);
    const counts: Record<PortalStage, number> = {
      BOOKED: 0,
      IN_TRANSIT: 0,
      AT_DESTINATION: 0,
      DELIVERED: 0,
      ATTENTION: 0,
    };
    let duePaise = 0;
    for (const b of rows) {
      const stage = portalStage(b.status as ShipmentStatus);
      if (stage && (stage !== 'DELIVERED' || (b.deliveredAt ?? new Date(0)) >= since)) {
        counts[stage]++;
      }
      duePaise += this.due(b, party.id);
    }
    return {
      customerName: party.name,
      company: { name: profile.brandName ?? profile.legalName, phone: profile.phone },
      counts,
      openRequests,
      duePaise,
    };
  }

  async bilties(user: CurrentUserContext, stage?: PortalStage): Promise<PortalBiltyRow[]> {
    const party = await this.myParty(user);
    const rows = await this.prisma.bilty.findMany({
      where: {
        ...this.mine(user.tenantId, party.id),
        status: stage ? { in: statusesInStage(stage) } : { not: 'CANCELLED' },
      },
      select: biltySelect,
      orderBy: [{ biltyDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
    return rows.map((b) => this.row(b, party.id));
  }

  /**
   * A bilty they sent, to book the same again (decision 0047): stations, goods and receiver.
   * Only bilties where they are the consignor, and only rail ones with both stations.
   */
  async biltyAgain(user: CurrentUserContext, id: string): Promise<PortalBookAgainDto> {
    const party = await this.myParty(user);
    const b = await this.prisma.bilty.findFirst({
      where: {
        id,
        tenantId: user.tenantId,
        consignorPartyId: party.id,
        status: { not: 'CANCELLED' },
      },
      select: {
        originStationId: true,
        destinationStationId: true,
        packages: true,
        actualWeightGrams: true,
        contents: true,
        declaredValuePaise: true,
        consigneeName: true,
        consigneeMobile: true,
      },
    });
    if (!b) throw new NotFoundException('Bilty not found');
    return {
      originStationId: b.originStationId,
      destinationStationId: b.destinationStationId,
      packages: b.packages,
      weightGrams: b.actualWeightGrams,
      goods: b.contents,
      declaredValuePaise: b.declaredValuePaise == null ? null : Number(b.declaredValuePaise),
      pickup: false,
      pickupAddress: null,
      pickupPincode: null,
      receiverName: b.consigneeName,
      receiverMobile: b.consigneeMobile,
    };
  }

  async bilty(user: CurrentUserContext, id: string): Promise<PortalBiltyDto> {
    const party = await this.myParty(user);
    const b = await this.prisma.bilty.findFirst({
      where: { id, ...this.mine(user.tenantId, party.id), status: { not: 'CANCELLED' } },
      select: {
        ...biltySelect,
        contents: true,
        grandTotalPaise: true,
        vehicleNumber: true,
        load: { select: { expectedArrivalDate: true } },
        // Status changes only; internal hub steps stay inside.
        events: {
          where: { label: null },
          orderBy: { createdAt: 'asc' },
          select: { toStatus: true, createdAt: true },
        },
      },
    });
    if (!b) throw new NotFoundException('Bilty not found');
    return {
      ...this.row(b, party.id),
      consignorName: b.consignorName,
      consigneeName: b.consigneeName,
      contents: b.contents,
      grandTotalPaise: b.grandTotalPaise,
      trainNumber: b.vehicleNumber,
      expectedArrival: expectedArrivalFor(b.status as ShipmentStatus, b.load?.expectedArrivalDate),
      timeline: b.events.map((e) => ({
        status: e.toStatus as ShipmentStatus,
        at: e.createdAt.toISOString(),
      })),
    };
  }

  /* ---------- Saved pickup addresses (decision 0040) ---------- */

  /** For the office: a customer's saved pickup places, as their portal shows them. */
  async addressesOf(tenantId: string, partyId: string): Promise<PartyAddressDto[]> {
    await this.owner(tenantId, { kind: 'PARTY', id: partyId });
    const rows = await this.prisma.partyAddress.findMany({
      where: { tenantId, partyId },
      orderBy: { label: 'asc' },
    });
    return rows.map(toAddress);
  }

  async addresses(user: CurrentUserContext): Promise<PartyAddressDto[]> {
    const party = await this.myParty(user);
    const rows = await this.prisma.partyAddress.findMany({
      where: { tenantId: user.tenantId, partyId: party.id },
      orderBy: { label: 'asc' },
    });
    return rows.map(toAddress);
  }

  async addAddress(user: CurrentUserContext, input: PartyAddressInput): Promise<PartyAddressDto> {
    const party = await this.myParty(user);
    const count = await this.prisma.partyAddress.count({
      where: { tenantId: user.tenantId, partyId: party.id },
    });
    if (count >= MAX_PARTY_ADDRESSES) {
      throw new BadRequestException(
        `You can keep up to ${MAX_PARTY_ADDRESSES} places; remove one first`,
      );
    }
    const row = await this.prisma.partyAddress.create({
      data: {
        tenantId: user.tenantId,
        partyId: party.id,
        label: input.label,
        address: input.address,
        pincode: input.pincode,
        contactName: input.contactName ?? null,
        contactMobile: input.contactMobile ?? null,
      },
    });
    return toAddress(row);
  }

  /** Only their own places; a booking that used one keeps its own copy of the address. */
  async removeAddress(user: CurrentUserContext, id: string): Promise<void> {
    const party = await this.myParty(user);
    const { count } = await this.prisma.partyAddress.deleteMany({
      where: { id, tenantId: user.tenantId, partyId: party.id },
    });
    if (!count) throw new NotFoundException('Address not found');
  }

  /* ---------- Helpers ---------- */

  /** The customer record of the logged-in portal user; refused if it is missing. */
  async myParty(user: CurrentUserContext) {
    const me = await this.prisma.user.findFirst({
      where: { id: user.userId, tenantId: user.tenantId, isActive: true },
      select: { party: { select: { id: true, name: true, mobile: true, email: true } } },
    });
    if (!me?.party) {
      throw new ForbiddenException('Your login is not linked to a customer. Contact the office.');
    }
    return me.party;
  }

  private mine(tenantId: string, partyId: string): Prisma.BiltyWhereInput {
    return { tenantId, OR: [{ consignorPartyId: partyId }, { consigneePartyId: partyId }] };
  }

  /** What this customer owes on the bilty: only when it is billed to them. */
  private due(b: BiltyRow, partyId: string) {
    const billed =
      (b.billTo === 'CONSIGNOR' && b.consignorPartyId === partyId) ||
      (b.billTo === 'CONSIGNEE' && b.consigneePartyId === partyId);
    return billed ? Math.max(0, b.balancePaise - b.collectedPaise) : 0;
  }

  private row(b: BiltyRow, partyId: string): PortalBiltyRow {
    const sent = b.consignorPartyId === partyId;
    const status = b.status as ShipmentStatus;
    return {
      id: b.id,
      number: b.number,
      biltyDate: b.biltyDate.toISOString().slice(0, 10),
      route: `${b.originCity} → ${b.destinationCity}`,
      direction: sent ? 'SENT' : 'RECEIVED',
      otherParty: sent ? b.consigneeName : b.consignorName,
      packages: b.packages,
      chargeableWeightGrams: b.chargeableWeightGrams,
      status,
      stage: portalStage(status) ?? 'ATTENTION',
      paymentType: b.paymentType as PaymentType,
      duePaise: this.due(b, partyId),
    };
  }

  private async owner(tenantId: string, owner: LoginOwner) {
    const found =
      owner.kind === 'PARTY'
        ? await this.prisma.party.findFirst({
            where: { id: owner.id, tenantId },
            select: { id: true, name: true },
          })
        : await this.prisma.leaseholder.findFirst({
            where: { id: owner.id, tenantId },
            select: { id: true, name: true },
          });
    if (!found) {
      throw new NotFoundException(
        owner.kind === 'PARTY' ? 'Customer not found' : 'Leaseholder not found',
      );
    }
    return found;
  }

  /** Only portal logins can be managed here, never office staff or agents. */
  private async portalUser(db: Prisma.TransactionClient, tenantId: string, id: string) {
    const u = await db.user.findFirst({
      where: {
        id,
        tenantId,
        OR: [{ partyId: { not: null } }, { leaseholderId: { not: null } }],
      },
    });
    if (!u) throw new NotFoundException('Portal login not found');
    return u;
  }

  private endSessions(db: Prisma.TransactionClient, userId: string) {
    return db.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'LOGOUT' },
    });
  }

  private record(
    tx: Prisma.TransactionClient,
    actor: CurrentUserContext,
    action: string,
    id: string,
    data: Record<string, unknown>,
  ) {
    return this.audit.record(
      {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action,
        entityType: 'User',
        entityId: id,
        data: toJson(data),
      },
      tx,
    );
  }
}
