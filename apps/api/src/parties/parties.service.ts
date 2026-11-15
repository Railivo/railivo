import { Injectable, NotFoundException } from '@nestjs/common';
import type { BiltyPartyInput, PartyDto, PartyInput } from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { CustomFieldsService, storedValues } from '../custom-fields/custom-fields.service';
import type { Party, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export function toPartyDto(p: Party): PartyDto {
  return {
    id: p.id,
    name: p.name,
    address: p.address,
    city: p.city,
    gstin: p.gstin,
    mobile: p.mobile,
    email: p.email,
    isCreditCustomer: p.isCreditCustomer,
    customFields: storedValues(p.customFields),
    creditCycle: p.creditCycle,
    creditLimitPaise: p.creditLimitPaise,
    notes: p.notes,
  };
}

function partyData(input: PartyInput) {
  return {
    name: input.name,
    address: input.address ?? null,
    city: input.city ?? null,
    gstin: input.gstin ?? null,
    mobile: input.mobile ?? null,
    email: input.email ?? null,
    isCreditCustomer: input.isCreditCustomer,
    creditCycle: input.isCreditCustomer ? (input.creditCycle ?? null) : null,
    creditLimitPaise: input.isCreditCustomer ? (input.creditLimitPaise ?? null) : null,
    notes: input.notes ?? null,
  };
}

/** A customer's own fields as custom-field formulas and conditions see them. */
function partyScope(input: PartyInput) {
  return {
    is_credit_customer: input.isCreditCustomer,
    has_gstin: Boolean(input.gstin),
    city: input.city ?? null,
  };
}

@Injectable()
export class PartiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly customFields: CustomFieldsService,
  ) {}

  async list(tenantId: string, search?: string, creditOnly = false): Promise<PartyDto[]> {
    const term = search?.trim();
    const parties = await this.prisma.party.findMany({
      where: {
        tenantId,
        ...(creditOnly ? { isCreditCustomer: true } : {}),
        ...(term
          ? {
              OR: [
                { name: { contains: term, mode: 'insensitive' } },
                { mobile: { contains: term } },
                { gstin: { contains: term.toUpperCase() } },
                { city: { contains: term, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { name: 'asc' },
      take: 200,
    });
    return parties.map(toPartyDto);
  }

  async get(tenantId: string, id: string): Promise<PartyDto> {
    const party = await this.prisma.party.findFirst({ where: { id, tenantId } });
    if (!party) throw new NotFoundException('Party not found');
    return toPartyDto(party);
  }

  async create(user: CurrentUserContext, input: PartyInput): Promise<PartyDto> {
    const customFields = await this.customFields.apply(
      user.tenantId,
      'PARTY',
      input.customFields,
      partyScope(input),
    );
    const party = await this.prisma.party.create({
      data: { tenantId: user.tenantId, customFields, ...partyData(input) },
    });
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      action: 'party.created',
      entityType: 'Party',
      entityId: party.id,
      data: toJson(partyData(input)),
    });
    return toPartyDto(party);
  }

  async update(user: CurrentUserContext, id: string, input: PartyInput): Promise<PartyDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.party.findFirst({ where: { id, tenantId: user.tenantId } });
      if (!before) throw new NotFoundException('Party not found');
      const customFields = await this.customFields.apply(
        user.tenantId,
        'PARTY',
        input.customFields,
        partyScope(input),
        tx,
      );
      const updated = await tx.party.update({
        where: { id },
        data: { ...partyData(input), customFields },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'party.updated',
          entityType: 'Party',
          entityId: id,
          data: toJson({ before: toPartyDto(before), after: toPartyDto(updated) }),
        },
        tx,
      );
      return toPartyDto(updated);
    });
  }

  /**
   * The address-book party for a bilty's consignor or consignee: the one picked, else one
   * matching the GSTIN, else the mobile number, else a new party. Existing parties are not
   * overwritten from a bilty; edit them in the address book.
   */
  async resolveForBilty(
    tx: Prisma.TransactionClient,
    tenantId: string,
    input: BiltyPartyInput,
  ): Promise<Party> {
    if (input.partyId) {
      const picked = await tx.party.findFirst({ where: { id: input.partyId, tenantId } });
      if (!picked) throw new NotFoundException('The chosen party was not found');
      return picked;
    }
    if (input.gstin) {
      const byGstin = await tx.party.findFirst({ where: { tenantId, gstin: input.gstin } });
      if (byGstin) return byGstin;
    }
    if (input.mobile && !input.gstin) {
      const byMobile = await tx.party.findFirst({
        where: {
          tenantId,
          mobile: input.mobile,
          name: { equals: input.name, mode: 'insensitive' },
        },
      });
      if (byMobile) return byMobile;
    }
    return tx.party.create({
      data: {
        tenantId,
        name: input.name,
        address: input.address ?? null,
        gstin: input.gstin ?? null,
        mobile: input.mobile ?? null,
      },
    });
  }
}
