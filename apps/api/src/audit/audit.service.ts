import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEntry {
  tenantId: string;
  actorUserId?: string | null;
  /** Dotted name, e.g. "auth.login" or "shipment.status_changed". */
  action: string;
  entityType?: string;
  entityId?: string;
  ip?: string | null;
  data?: Prisma.InputJsonValue;
}

/** Append-only record of who did what. Never update or delete audit rows. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, tx: Prisma.TransactionClient = this.prisma): Promise<void> {
    await tx.auditLog.create({
      data: {
        tenantId: entry.tenantId,
        actorUserId: entry.actorUserId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        ip: entry.ip ?? null,
        data: entry.data,
      },
    });
  }
}
