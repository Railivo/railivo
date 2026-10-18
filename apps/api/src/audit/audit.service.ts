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

/** Plain JSON for audit data: drops undefined fields and turns dates into ISO strings. */
export function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(
    JSON.stringify(value, (_key, v) => (typeof v === 'bigint' ? Number(v) : v)),
  ) as Prisma.InputJsonValue;
}

function toRow(entry: AuditEntry) {
  return {
    tenantId: entry.tenantId,
    actorUserId: entry.actorUserId ?? null,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    ip: entry.ip ?? null,
    data: entry.data,
  };
}

/** Append-only record of who did what. Never update or delete audit rows. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, tx: Prisma.TransactionClient = this.prisma): Promise<void> {
    await tx.auditLog.create({ data: toRow(entry) });
  }

  /** Records many entries in one query, e.g. every rate changed by an import. */
  async recordMany(entries: AuditEntry[], tx: Prisma.TransactionClient = this.prisma) {
    if (entries.length === 0) return;
    await tx.auditLog.createMany({ data: entries.map(toRow) });
  }
}
