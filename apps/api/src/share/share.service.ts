import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type BiltyDto,
  can,
  type LeaseSheetDto,
  type PublicShareDto,
  type ShareKind,
  type ShareLinkDto,
  type ShareLinkInput,
} from '@railivo/shared';
import { branchScope } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { BiltiesService } from '../bilties/bilties.service';
import { CustomFieldsService } from '../custom-fields/custom-fields.service';
import type { Prisma } from '../generated/prisma/client';
import { PhotosService } from '../photos/photos.service';
import { PrismaService } from '../prisma/prisma.service';
import { QuotationsService } from '../quotations/quotations.service';
import { RequirementsService } from '../requirements/requirements.service';
import { SettingsService } from '../settings/settings.service';
import { LoadsService } from '../shipments/loads.service';

const NOT_FOUND = 'This link has expired or does not exist. Ask the sender for a new one.';
const ENTITY: Record<ShareKind, string> = {
  BILTY: 'Bilty',
  LOAD: 'Load',
  QUOTATION: 'Quotation',
  LEASE_LOAD: 'Load',
  REQUIREMENT: 'Requirement',
};

function hash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function toDto(l: Prisma.ShareLinkGetPayload<object>, token?: string): ShareLinkDto {
  return {
    id: l.id,
    kind: l.kind as ShareKind,
    entityId: l.entityId,
    ...(token ? { token } : {}),
    createdByName: l.createdByName,
    createdAt: l.createdAt.toISOString(),
    expiresAt: l.expiresAt.toISOString(),
    revokedAt: l.revokedAt?.toISOString() ?? null,
    viewCount: l.viewCount,
    lastViewedAt: l.lastViewedAt?.toISOString() ?? null,
  };
}

/** Shared copies keep only what is printed: no warnings, internal fields or delivery notes. */
function forSharing(b: BiltyDto, printKeys: string[]): BiltyDto {
  return {
    ...b,
    warnings: [],
    hub: null,
    customFields: Object.fromEntries(
      Object.entries(b.customFields).filter(([k]) => printKeys.includes(k)),
    ),
  };
}

/**
 * Private, expiring links so a bilty or a load can be sent to customers and agents without a
 * login (docs/PLAN.md 5.11). Only a hash of the token is stored.
 */
@Injectable()
export class ShareService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly bilties: BiltiesService,
    private readonly loads: LoadsService,
    private readonly customFields: CustomFieldsService,
    private readonly quotations: QuotationsService,
    private readonly photos: PhotosService,
    private readonly requirements: RequirementsService,
  ) {}

  async create(user: CurrentUserContext, input: ShareLinkInput): Promise<ShareLinkDto> {
    await this.assertCanSee(user, input.kind, input.id);
    const token = randomBytes(24).toString('base64url');
    const me = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { name: true },
    });
    const link = await this.prisma.shareLink.create({
      data: {
        tenantId: user.tenantId,
        tokenHash: hash(token),
        kind: input.kind,
        entityId: input.id,
        createdById: user.userId,
        createdByName: me?.name ?? null,
        expiresAt: new Date(Date.now() + input.days * 24 * 3_600_000),
      },
    });
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      action: 'share_link.created',
      entityType: ENTITY[input.kind],
      entityId: input.id,
      data: { days: input.days },
    });
    return toDto(link, token);
  }

  async list(user: CurrentUserContext, kind: ShareKind, id: string): Promise<ShareLinkDto[]> {
    await this.assertCanSee(user, kind, id);
    const rows = await this.prisma.shareLink.findMany({
      where: { tenantId: user.tenantId, kind, entityId: id },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return rows.map((r) => toDto(r));
  }

  async revoke(user: CurrentUserContext, id: string): Promise<ShareLinkDto> {
    const link = await this.prisma.shareLink.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!link) throw new NotFoundException('Link not found');
    await this.assertCanSee(user, link.kind as ShareKind, link.entityId);
    const updated = await this.prisma.shareLink.update({
      where: { id },
      data: { revokedAt: link.revokedAt ?? new Date() },
    });
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      action: 'share_link.revoked',
      entityType: ENTITY[link.kind as ShareKind],
      entityId: link.entityId,
    });
    return toDto(updated);
  }

  /** What the person opening the link sees. Every failure gives the same answer. */
  async open(token: string): Promise<PublicShareDto> {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw new NotFoundException(NOT_FOUND);
    const link = await this.prisma.shareLink.findUnique({
      where: { tokenHash: hash(token) },
      include: { tenant: { select: { isActive: true } } },
    });
    if (!link || link.revokedAt || link.expiresAt < new Date() || !link.tenant.isActive) {
      throw new NotFoundException(NOT_FOUND);
    }
    const tenantId = link.tenantId;
    const [company, printLayouts, branches, defs] = await Promise.all([
      this.settings.getProfile(tenantId),
      this.settings.getPrintLayouts(tenantId),
      this.settings.listBranches(tenantId),
      this.customFields.list(tenantId, 'BILTY'),
    ]);
    const printFields = defs.filter((d) => d.isActive && d.showOnPrint);
    const keys = printFields.map((d) => d.key);

    let load: PublicShareDto['load'] = null;
    let bilties: BiltyDto[] = [];
    let quotation: PublicShareDto['quotation'] = null;
    let leaseSheet: LeaseSheetDto | null = null;
    let requirementSheet: PublicShareDto['requirementSheet'] = null;
    try {
      if (link.kind === 'REQUIREMENT') {
        // Only while it is assigned: once booked, declined or taken back, the link stops.
        requirementSheet = await this.requirements.sheet(tenantId, link.entityId);
        if (!requirementSheet) throw new NotFoundException(NOT_FOUND);
      } else if (link.kind === 'LEASE_LOAD') {
        leaseSheet = await this.leaseSheet(tenantId, link.entityId);
      } else if (link.kind === 'BILTY') {
        bilties = [await this.bilties.get(tenantId, link.entityId)];
      } else if (link.kind === 'QUOTATION') {
        quotation = await this.quotations.get(tenantId, link.entityId);
      } else {
        load = await this.loads.get(tenantId, link.entityId);
        bilties = await Promise.all(load.bilties.map((b) => this.bilties.get(tenantId, b.id)));
      }
    } catch {
      throw new NotFoundException(NOT_FOUND);
    }
    if (bilties.some((b) => b.status === 'CANCELLED') && link.kind === 'BILTY') {
      throw new NotFoundException(NOT_FOUND);
    }
    await this.prisma.shareLink.update({
      where: { id: link.id },
      data: { viewCount: { increment: 1 }, lastViewedAt: new Date() },
    });
    const photos =
      link.kind === 'BILTY'
        ? await this.photos.forShare(tenantId, { biltyId: link.entityId })
        : link.kind === 'LOAD' || link.kind === 'LEASE_LOAD'
          ? await this.photos.forShare(tenantId, { loadId: link.entityId })
          : [];
    return {
      kind: link.kind as ShareKind,
      expiresAt: link.expiresAt.toISOString(),
      company,
      printLayouts,
      branches: branches.filter(
        (b) =>
          bilties.some((x) => x.branch.id === b.id) ||
          load?.branch.id === b.id ||
          quotation?.branch.id === b.id,
      ),
      printFields,
      load: load ? { ...load, customFields: {} } : null,
      bilties: bilties.map((b) => forSharing(b, keys)),
      quotation,
      photos,
      leaseSheet,
      requirementSheet,
    };
  }

  /** The leaseholder's view of a load (decision 0035): no customers, freight or To Pay. */
  private async leaseSheet(tenantId: string, loadId: string): Promise<LeaseSheetDto> {
    const l = await this.prisma.load.findFirst({
      where: { id: loadId, tenantId, bookingType: 'LEASE', status: { not: 'CANCELLED' } },
      include: {
        bilties: {
          where: { status: { not: 'CANCELLED' } },
          orderBy: { number: 'asc' },
          select: {
            number: true,
            packages: true,
            chargeableWeightGrams: true,
            packing: true,
            contents: true,
            destinationCity: true,
            destinationStation: { select: { code: true } },
          },
        },
      },
    });
    if (!l?.leaseholderId) throw new NotFoundException(NOT_FOUND);
    const [holder, lease, stations] = await Promise.all([
      this.prisma.leaseholder.findFirst({
        where: { id: l.leaseholderId, tenantId },
        select: { name: true },
      }),
      l.leaseId
        ? this.prisma.lease.findFirst({
            where: { id: l.leaseId, tenantId },
            select: { compartment: true },
          })
        : null,
      this.prisma.station.findMany({
        where: {
          id: { in: [l.originStationId, l.destinationStationId].filter((v): v is string => !!v) },
        },
        select: { id: true, code: true, name: true },
      }),
    ]);
    const station = (id: string | null) => {
      const st = stations.find((x) => x.id === id);
      return st ? `${st.code} · ${st.name}` : null;
    };
    const rows = l.bilties.map((b) => ({
      number: b.number,
      to: b.destinationStation?.code ?? b.destinationCity ?? '',
      packages: b.packages,
      chargeableWeightGrams: b.chargeableWeightGrams,
      packing: b.packing,
      contents: b.contents,
    }));
    return {
      number: l.number,
      status: l.status,
      leaseholderName: holder?.name ?? '',
      from: station(l.originStationId) ?? '',
      to: station(l.destinationStationId) ?? 'Several stations',
      trainNumber: l.trainNumber,
      trainName: l.trainName,
      departureDate: l.departureDate?.toISOString().slice(0, 10) ?? null,
      compartment: lease?.compartment ?? null,
      pwbNumber: l.pwbNumber,
      mrNumber: l.mrNumber,
      mrAmountPaise: l.mrAmountPaise,
      totals: {
        bilties: rows.length,
        packages: rows.reduce((n, r) => n + r.packages, 0),
        chargeableWeightGrams: rows.reduce((n, r) => n + r.chargeableWeightGrams, 0),
      },
      rows,
    };
  }

  /** The sharer must be able to see the record, within their branches. */
  private async assertCanSee(user: CurrentUserContext, kind: ShareKind, id: string) {
    const area = kind === 'LOAD' || kind === 'LEASE_LOAD' ? 'loads' : 'bilties';
    if (kind === 'REQUIREMENT') {
      if (!can(user.permissions, 'bilties', 'VIEW')) {
        throw new ForbiddenException('You cannot share this');
      }
      await this.requirements.assertShareable(user, id);
      return;
    }
    if (!can(user.permissions, area, 'VIEW')) throw new ForbiddenException('You cannot share this');
    const where = { id, tenantId: user.tenantId, ...branchScope(user.branchIds) };
    if (kind === 'LEASE_LOAD') {
      const load = await this.prisma.load.findFirst({
        where,
        select: { bookingType: true, leaseholderId: true },
      });
      if (!load) throw new NotFoundException('Load not found');
      if (load.bookingType !== 'LEASE' || !load.leaseholderId) {
        throw new BadRequestException('Choose the leaseholder on this load first');
      }
      return;
    }
    const found =
      kind === 'BILTY'
        ? await this.prisma.bilty.findFirst({ where, select: { id: true } })
        : kind === 'LOAD'
          ? await this.prisma.load.findFirst({ where, select: { id: true } })
          : await this.prisma.quotation.findFirst({ where, select: { id: true } });
    if (!found) throw new NotFoundException(`${ENTITY[kind]} not found`);
  }
}
