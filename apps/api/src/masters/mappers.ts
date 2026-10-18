import { ConflictException, NotFoundException } from '@nestjs/common';
import type { LeaseDto, StationRef } from '@railivo/shared';
import { Prisma } from '../generated/prisma/client';

export const stationRefSelect = {
  id: true,
  code: true,
  name: true,
  city: { select: { name: true } },
} satisfies Prisma.StationSelect;

type StationRefRow = Prisma.StationGetPayload<{ select: typeof stationRefSelect }>;

export function toStationRef(station: StationRefRow): StationRef {
  return { id: station.id, code: station.code, name: station.name, city: station.city.name };
}

export const leaseInclude = {
  fromStation: { select: stationRefSelect },
  toStation: { select: stationRefSelect },
} satisfies Prisma.LeaseInclude;

type LeaseRow = Prisma.LeaseGetPayload<{ include: typeof leaseInclude }>;

function toIsoDate(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

export function toLeaseDto(lease: LeaseRow): LeaseDto {
  return {
    id: lease.id,
    leaseholderId: lease.leaseholderId,
    trainNumber: lease.trainNumber,
    trainName: lease.trainName,
    fromStation: lease.fromStation ? toStationRef(lease.fromStation) : null,
    toStation: lease.toStation ? toStationRef(lease.toStation) : null,
    compartment: lease.compartment,
    capacityKg: lease.capacityKg,
    leaseAmountPaise: lease.leaseAmountPaise === null ? null : Number(lease.leaseAmountPaise),
    validFrom: toIsoDate(lease.validFrom),
    validTo: toIsoDate(lease.validTo),
    notes: lease.notes,
  };
}

/** Turns a unique-constraint violation into a clear 409 instead of a 500. */
export function rethrowUnique(error: unknown, message: string): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw new ConflictException(message);
  }
  throw error;
}

/** Every referenced station must exist in the caller's tenant. */
export async function assertStationsInTenant(
  tx: Prisma.TransactionClient,
  tenantId: string,
  stationIds: (string | null | undefined)[],
): Promise<void> {
  const ids = [...new Set(stationIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return;
  const found = await tx.station.count({ where: { tenantId, id: { in: ids } } });
  if (found !== ids.length) {
    throw new NotFoundException('One or more stations were not found');
  }
}

/** Finds a city by name (ignoring case) or creates it. */
export async function findOrCreateCity(
  tx: Prisma.TransactionClient,
  tenantId: string,
  name: string,
  state?: string,
): Promise<string> {
  const existing = await tx.city.findFirst({
    where: { tenantId, name: { equals: name, mode: 'insensitive' } },
    select: { id: true, state: true },
  });
  if (existing) {
    if (state && !existing.state) {
      await tx.city.update({ where: { id: existing.id }, data: { state } });
    }
    return existing.id;
  }
  const created = await tx.city.create({ data: { tenantId, name, state }, select: { id: true } });
  return created.id;
}
