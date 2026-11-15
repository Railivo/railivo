import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  can,
  PHOTO_CATEGORIES,
  PHOTO_MAX_BYTES,
  type PhotoCategory,
  type PhotoDto,
  type PhotoMeta,
  type PublicPhotoDto,
  sniffImageType,
} from '@railivo/shared';
import { branchScope } from '../access/access.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

/** An uploaded file as multer hands it over (memory storage). */
export interface UploadedImage {
  buffer: Buffer;
  size: number;
}

type Row = Prisma.PhotoGetPayload<{
  include: {
    bilty: { select: { id: true; number: true } };
    load: { select: { id: true; number: true } };
  };
}>;

const include = {
  bilty: { select: { id: true, number: true } },
  load: { select: { id: true, number: true } },
} satisfies Prisma.PhotoInclude;

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
/** How many photos a customer can add to one claim. */
const CLAIM_PHOTO_LIMIT = 10;
const istDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export interface PhotoFilters {
  biltyId?: string;
  loadId?: string;
  category?: PhotoCategory;
  branchId?: string;
  from?: string;
  to?: string;
  /** Part of a bilty or load number. */
  q?: string;
  /** Older than this photo, for the next page. */
  before?: string;
}

/**
 * Photos on bilties and loads (docs/PLAN.md 5.10). Files go to private storage; the API hands
 * out short-lived links. A removed photo stays in storage and in the table, marked removed.
 */
@Injectable()
export class PhotosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  async addToBilty(
    user: CurrentUserContext,
    biltyId: string,
    file: UploadedImage | undefined,
    meta: PhotoMeta,
  ): Promise<PhotoDto> {
    const bilty = await this.prisma.bilty.findFirst({
      where: { id: biltyId, tenantId: user.tenantId, ...branchScope(user.branchIds) },
      select: { id: true, branchId: true },
    });
    if (!bilty) throw new NotFoundException('Bilty not found');
    return this.save(user, { branchId: bilty.branchId, biltyId: bilty.id }, file, meta);
  }

  async addToLoad(
    user: CurrentUserContext,
    loadId: string,
    file: UploadedImage | undefined,
    meta: PhotoMeta,
  ): Promise<PhotoDto> {
    const load = await this.prisma.load.findFirst({
      where: { id: loadId, tenantId: user.tenantId, ...branchScope(user.branchIds) },
      select: { id: true, branchId: true },
    });
    if (!load) throw new NotFoundException('Load not found');
    return this.save(user, { branchId: load.branchId, loadId: load.id }, file, meta);
  }

  /**
   * A photo for a claim (decision 0052): saved on the claim's bilty as a Damage photo. The
   * customer adds theirs while the claim is open (`partyId` set); the office at any time.
   */
  async addToClaim(
    user: CurrentUserContext,
    claimId: string,
    file: UploadedImage | undefined,
    meta: PhotoMeta,
    partyId?: string,
  ): Promise<PublicPhotoDto> {
    const claim = await this.prisma.claim.findFirst({
      where: {
        id: claimId,
        tenantId: user.tenantId,
        ...(partyId ? { partyId } : { bilty: branchScope(user.branchIds) }),
      },
      select: { id: true, status: true, bilty: { select: { id: true, branchId: true } } },
    });
    if (!claim) throw new NotFoundException('Claim not found');
    if (partyId) {
      if (claim.status === 'SETTLED' || claim.status === 'REJECTED') {
        throw new BadRequestException('This claim is closed');
      }
      const count = await this.prisma.photo.count({
        where: { tenantId: user.tenantId, claimId: claim.id, removedAt: null },
      });
      if (count >= CLAIM_PHOTO_LIMIT) {
        throw new BadRequestException(`A claim can have up to ${CLAIM_PHOTO_LIMIT} photos`);
      }
    }
    const photo = await this.save(
      user,
      { branchId: claim.bilty.branchId, biltyId: claim.bilty.id, claimId: claim.id },
      file,
      { ...meta, category: 'DAMAGE' },
    );
    return {
      id: photo.id,
      url: photo.url,
      category: photo.category,
      caption: photo.caption,
      createdAt: photo.createdAt,
    };
  }

  /** A claim's photos, for the office and the customer alike: no names of who took them. */
  async forClaim(tenantId: string, claimId: string): Promise<PublicPhotoDto[]> {
    return this.forShare(tenantId, { claimId });
  }

  private async save(
    user: CurrentUserContext,
    target: { branchId: string; biltyId?: string; loadId?: string; claimId?: string },
    file: UploadedImage | undefined,
    meta: PhotoMeta,
  ): Promise<PhotoDto> {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a photo');
    if (file.size > PHOTO_MAX_BYTES) throw new BadRequestException('A photo can be up to 10 MB');
    const contentType = sniffImageType(file.buffer);
    if (!contentType) throw new BadRequestException('Only JPEG, PNG or WebP photos can be added');
    this.storage.assertReady();

    const now = new Date();
    const key = `${user.tenantId}/photos/${istDay(now).slice(0, 7)}/${randomUUID()}.${EXT[contentType]}`;
    await this.storage.put(key, file.buffer, contentType);
    const me = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { name: true },
    });
    const row = await this.prisma.photo.create({
      data: {
        tenantId: user.tenantId,
        branchId: target.branchId,
        biltyId: target.biltyId ?? null,
        loadId: target.loadId ?? null,
        claimId: target.claimId ?? null,
        category: meta.category,
        caption: meta.caption ?? null,
        storageKey: key,
        contentType,
        sizeBytes: file.size,
        width: meta.width ?? null,
        height: meta.height ?? null,
        takenById: user.userId,
        takenByName: me?.name ?? null,
      },
      include,
    });
    return this.toDto(row);
  }

  async list(user: CurrentUserContext, f: PhotoFilters, take = 60): Promise<PhotoDto[]> {
    const before = f.before
      ? await this.prisma.photo.findFirst({
          where: { id: f.before, tenantId: user.tenantId },
          select: { createdAt: true },
        })
      : null;
    const rows = await this.prisma.photo.findMany({
      where: {
        tenantId: user.tenantId,
        ...branchScope(user.branchIds),
        removedAt: null,
        ...(f.biltyId ? { biltyId: f.biltyId } : {}),
        ...(f.loadId ? { loadId: f.loadId } : {}),
        ...(f.category && PHOTO_CATEGORIES.includes(f.category) ? { category: f.category } : {}),
        ...(f.branchId ? { branchId: f.branchId } : {}),
        ...(f.from || f.to || before
          ? {
              createdAt: {
                ...(f.from ? { gte: new Date(`${f.from}T00:00:00+05:30`) } : {}),
                ...(f.to ? { lte: new Date(`${f.to}T23:59:59.999+05:30`) } : {}),
                ...(before ? { lt: before.createdAt } : {}),
              },
            }
          : {}),
        ...(f.q
          ? {
              OR: [
                { bilty: { number: { contains: f.q, mode: 'insensitive' as const } } },
                { load: { number: { contains: f.q, mode: 'insensitive' as const } } },
              ],
            }
          : {}),
      },
      include,
      orderBy: { createdAt: 'desc' },
      take: Math.min(take, 120),
    });
    return Promise.all(rows.map((r) => this.toDto(r)));
  }

  /**
   * Removing a photo needs a reason. The person who added it may remove it on the same day;
   * after that, or for anyone else's photo, it needs full access to bilties.
   */
  async remove(user: CurrentUserContext, id: string, reason: string): Promise<PhotoDto> {
    const photo = await this.prisma.photo.findFirst({
      where: { id, tenantId: user.tenantId, ...branchScope(user.branchIds) },
    });
    if (!photo) throw new NotFoundException('Photo not found');
    if (photo.removedAt) throw new BadRequestException('This photo is already removed');
    const own = photo.takenById === user.userId && istDay(photo.createdAt) === istDay(new Date());
    if (!own && !can(user.permissions, 'bilties', 'FULL')) {
      throw new ForbiddenException(
        'Only the person who added it can remove a photo, on the same day. Ask an admin.',
      );
    }
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.photo.update({
        where: { id },
        data: { removedAt: new Date(), removedReason: reason, removedById: user.userId },
        include,
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'photo.removed',
          entityType: 'Photo',
          entityId: id,
          data: toJson({ reason, biltyId: photo.biltyId, loadId: photo.loadId }),
        },
        tx,
      );
      return updated;
    });
    return this.toDto(row);
  }

  /* ----- Agents (docs/PLAN.md 5.10) ----- */

  /**
   * What an agent may photograph: bilties leaving from or arriving at their stations or sent to
   * a hub they work, and loads from or to their stations or naming them as an agent.
   */
  private async agentScope(user: CurrentUserContext) {
    const me = await this.prisma.user.findFirst({
      where: { id: user.userId, tenantId: user.tenantId },
      select: { agent: { select: { id: true, isActive: true, stations: true } } },
    });
    const agent = me?.agent;
    if (!agent?.isActive) {
      throw new ForbiddenException(
        'Your login is not linked to an active agent. Contact the office.',
      );
    }
    const stations = agent.stations.map((s) => s.stationId);
    const bilty: Prisma.BiltyWhereInput = {
      OR: [
        { originStationId: { in: stations } },
        { destinationStationId: { in: stations } },
        { hubDispatch: { hub: { agentIds: { has: agent.id } } } },
      ],
    };
    const load: Prisma.LoadWhereInput = {
      OR: [
        { originStationId: { in: stations } },
        { destinationStationId: { in: stations } },
        { originAgentId: agent.id },
        { destinationAgentId: agent.id },
      ],
    };
    return { bilty, load };
  }

  async addForAgent(
    user: CurrentUserContext,
    target: { kind: 'bilty' | 'load'; id: string },
    file: UploadedImage | undefined,
    meta: PhotoMeta,
  ): Promise<PhotoDto> {
    const scope = await this.agentScope(user);
    if (target.kind === 'bilty') {
      const bilty = await this.prisma.bilty.findFirst({
        where: { id: target.id, tenantId: user.tenantId, ...scope.bilty },
        select: { id: true, branchId: true },
      });
      if (!bilty) throw new NotFoundException('This bilty is not at one of your stations');
      return this.save(user, { branchId: bilty.branchId, biltyId: bilty.id }, file, meta);
    }
    const load = await this.prisma.load.findFirst({
      where: { id: target.id, tenantId: user.tenantId, ...scope.load },
      select: { id: true, branchId: true },
    });
    if (!load) throw new NotFoundException('This load is not at one of your stations');
    return this.save(user, { branchId: load.branchId, loadId: load.id }, file, meta);
  }

  /** Photos on the agent's bilties and loads, newest first. */
  async listForAgent(
    user: CurrentUserContext,
    f: { biltyId?: string; loadId?: string; before?: string },
  ): Promise<PhotoDto[]> {
    const scope = await this.agentScope(user);
    const before = f.before
      ? await this.prisma.photo.findFirst({
          where: { id: f.before, tenantId: user.tenantId },
          select: { createdAt: true },
        })
      : null;
    const rows = await this.prisma.photo.findMany({
      where: {
        tenantId: user.tenantId,
        removedAt: null,
        ...(f.biltyId ? { biltyId: f.biltyId } : {}),
        ...(f.loadId ? { loadId: f.loadId } : {}),
        ...(before ? { createdAt: { lt: before.createdAt } } : {}),
        OR: [{ bilty: scope.bilty }, { load: scope.load }],
      },
      include,
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    return Promise.all(rows.map((r) => this.toDto(r)));
  }

  /** An agent removes only their own photos, on the day they were taken. */
  async removeForAgent(user: CurrentUserContext, id: string, reason: string): Promise<PhotoDto> {
    const photo = await this.prisma.photo.findFirst({
      where: { id, tenantId: user.tenantId, takenById: user.userId },
      select: { createdAt: true },
    });
    if (!photo) throw new NotFoundException('Photo not found');
    if (istDay(photo.createdAt) !== istDay(new Date())) {
      throw new ForbiddenException(
        'Photos can be removed only on the day they were taken. Ask the office.',
      );
    }
    return this.remove(user, id, reason);
  }

  /** Photos for a shared link: a load's own photos, or a bilty's. */
  async forShare(
    tenantId: string,
    where: { biltyId?: string; loadId?: string; claimId?: string },
  ): Promise<PublicPhotoDto[]> {
    const rows = await this.prisma.photo.findMany({
      where: { tenantId, removedAt: null, ...where },
      orderBy: { createdAt: 'asc' },
      take: 60,
    });
    return Promise.all(
      rows.map(async (r) => ({
        id: r.id,
        url: await this.storage.link(r.storageKey, r.contentType, 60 * 60),
        category: r.category,
        caption: r.caption,
        createdAt: r.createdAt.toISOString(),
      })),
    );
  }

  private async toDto(r: Row): Promise<PhotoDto> {
    return {
      id: r.id,
      url: await this.storage.link(r.storageKey, r.contentType),
      category: r.category,
      caption: r.caption,
      width: r.width,
      height: r.height,
      sizeBytes: r.sizeBytes,
      bilty: r.bilty,
      load: r.load,
      takenById: r.takenById,
      takenByName: r.takenByName,
      createdAt: r.createdAt.toISOString(),
      removedAt: r.removedAt?.toISOString() ?? null,
      removedReason: r.removedReason,
    };
  }
}
