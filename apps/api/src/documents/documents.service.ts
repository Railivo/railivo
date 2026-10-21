import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type AccessLevel,
  can,
  DOCUMENT_MAX_BYTES,
  DOCUMENT_OWNER_AREAS,
  type DocumentDto,
  type DocumentMeta,
  type DocumentOwner,
  sniffDocumentType,
} from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

/** An uploaded file as multer hands it over (memory storage). */
export interface UploadedDocument {
  buffer: Buffer;
  size: number;
  originalname?: string;
}

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
const istDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/**
 * KYC and other documents on customers, agents and leaseholders (docs/PLAN.md 5.11). Access
 * follows the record: customers need the parties area, agents and leaseholders the masters area.
 * Files are private and never deleted; removal is marked and audited.
 */
@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  private assertCan(user: CurrentUserContext, ownerType: DocumentOwner, level: AccessLevel) {
    if (!can(user.permissions, DOCUMENT_OWNER_AREAS[ownerType], level)) {
      throw new ForbiddenException('You cannot see or change documents here');
    }
  }

  /** The customer, agent or leaseholder must belong to the caller's company. */
  private async assertOwner(tenantId: string, ownerType: DocumentOwner, ownerId: string) {
    const where = { id: ownerId, tenantId };
    const found =
      ownerType === 'PARTY'
        ? await this.prisma.party.findFirst({ where, select: { id: true } })
        : ownerType === 'AGENT'
          ? await this.prisma.agent.findFirst({ where, select: { id: true } })
          : await this.prisma.leaseholder.findFirst({ where, select: { id: true } });
    if (!found) throw new NotFoundException('Not found');
  }

  async list(
    user: CurrentUserContext,
    ownerType: DocumentOwner,
    ownerId: string,
  ): Promise<DocumentDto[]> {
    this.assertCan(user, ownerType, 'VIEW');
    const rows = await this.prisma.document.findMany({
      where: { tenantId: user.tenantId, ownerType, ownerId, removedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    return Promise.all(rows.map((r) => this.toDto(r)));
  }

  async add(
    user: CurrentUserContext,
    file: UploadedDocument | undefined,
    meta: DocumentMeta,
  ): Promise<DocumentDto> {
    this.assertCan(user, meta.ownerType, 'EDIT');
    await this.assertOwner(user.tenantId, meta.ownerType, meta.ownerId);
    if (!file?.buffer?.length) throw new BadRequestException('Choose a file');
    if (file.size > DOCUMENT_MAX_BYTES) {
      throw new BadRequestException('A document can be up to 10 MB');
    }
    const contentType = sniffDocumentType(file.buffer);
    if (!contentType) {
      throw new BadRequestException('Only PDF, JPEG, PNG or WebP files can be added');
    }
    this.storage.assertReady();
    const key = `${user.tenantId}/documents/${meta.ownerType.toLowerCase()}/${meta.ownerId}/${randomUUID()}.${EXT[contentType]}`;
    await this.storage.put(key, file.buffer, contentType);
    const me = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { name: true },
    });
    const fileName = (file.originalname ?? '').replace(/[^\w .()-]/g, '').slice(0, 120);
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.document.create({
        data: {
          tenantId: user.tenantId,
          ownerType: meta.ownerType,
          ownerId: meta.ownerId,
          kind: meta.kind,
          number: meta.number ?? null,
          note: meta.note ?? null,
          fileName: fileName || `document.${EXT[contentType]}`,
          storageKey: key,
          contentType,
          sizeBytes: file.size,
          uploadedById: user.userId,
          uploadedByName: me?.name ?? null,
        },
      });
      await this.record(tx, user, 'document.added', created.id, {
        ownerType: meta.ownerType,
        ownerId: meta.ownerId,
        kind: meta.kind,
      });
      return created;
    });
    return this.toDto(row);
  }

  /** The uploader may remove it on the same day; otherwise full access to the area is needed. */
  async remove(user: CurrentUserContext, id: string, reason: string): Promise<void> {
    const doc = await this.prisma.document.findFirst({
      where: { id, tenantId: user.tenantId, removedAt: null },
    });
    if (!doc) throw new NotFoundException('Document not found');
    this.assertCan(user, doc.ownerType, 'EDIT');
    const own = doc.uploadedById === user.userId && istDay(doc.createdAt) === istDay(new Date());
    if (!own && !can(user.permissions, DOCUMENT_OWNER_AREAS[doc.ownerType], 'FULL')) {
      throw new ForbiddenException(
        'Only the person who added it can remove a document, on the same day. Ask an admin.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.document.update({
        where: { id },
        data: { removedAt: new Date(), removedReason: reason, removedById: user.userId },
      });
      await this.record(tx, user, 'document.removed', id, { kind: doc.kind, reason });
    });
  }

  private async toDto(r: Prisma.DocumentGetPayload<object>): Promise<DocumentDto> {
    return {
      id: r.id,
      ownerType: r.ownerType,
      ownerId: r.ownerId,
      kind: r.kind,
      number: r.number,
      note: r.note,
      fileName: r.fileName,
      contentType: r.contentType,
      sizeBytes: r.sizeBytes,
      url: await this.storage.link(r.storageKey, r.contentType),
      uploadedById: r.uploadedById,
      uploadedByName: r.uploadedByName,
      createdAt: r.createdAt.toISOString(),
    };
  }

  private async record(
    tx: Prisma.TransactionClient,
    user: CurrentUserContext,
    action: string,
    id: string,
    data: object,
  ) {
    await this.audit.record(
      {
        tenantId: user.tenantId,
        actorUserId: user.userId,
        action,
        entityType: 'Document',
        entityId: id,
        data: toJson(data),
      },
      tx,
    );
  }
}
