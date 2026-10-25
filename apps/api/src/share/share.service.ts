import { createHash, randomBytes } from 'node:crypto';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type BiltyDto,
  can,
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
import { SettingsService } from '../settings/settings.service';
import { LoadsService } from '../shipments/loads.service';

const NOT_FOUND = 'This link has expired or does not exist. Ask the sender for a new one.';
const ENTITY: Record<ShareKind, string> = { BILTY: 'Bilty', LOAD: 'Load', QUOTATION: 'Quotation' };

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
    try {
      if (link.kind === 'BILTY') {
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
        : link.kind === 'LOAD'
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
    };
  }

  /** The sharer must be able to see the record, within their branches. */
  private async assertCanSee(user: CurrentUserContext, kind: ShareKind, id: string) {
    const area = kind === 'LOAD' ? 'loads' : 'bilties';
    if (!can(user.permissions, area, 'VIEW')) throw new ForbiddenException('You cannot share this');
    const where = { id, tenantId: user.tenantId, ...branchScope(user.branchIds) };
    const found =
      kind === 'BILTY'
        ? await this.prisma.bilty.findFirst({ where, select: { id: true } })
        : kind === 'LOAD'
          ? await this.prisma.load.findFirst({ where, select: { id: true } })
          : await this.prisma.quotation.findFirst({ where, select: { id: true } });
    if (!found) throw new NotFoundException(`${ENTITY[kind]} not found`);
  }
}
