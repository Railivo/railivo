import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  allocateOldestFirst,
  type BillableBilty,
  financialYear,
  formatInr,
  type InvoiceDto,
  type InvoiceInput,
  type InvoiceListItem,
  type InvoicePaymentInput,
  type InvoiceStatus,
} from '@railivo/shared';
import { assertBranchAllowed, branchScope } from '../access/access.service';
import { PostingsService } from '../accounts/postings.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { invoiceDue, invoiceNotesPaise, nextReceiptNumber, refreshInvoiceStatus } from './billing';

type Db = Prisma.TransactionClient;

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/**
 * Bilties billed to this customer, the party who pays the freight: the consignor on Paid, the
 * consignee on To Pay, and on TBB whichever party the bilty is billed to.
 */
function billedTo(partyId: string): Prisma.BiltyWhereInput {
  return {
    OR: [
      { paymentType: 'PAID', consignorPartyId: partyId },
      { paymentType: 'TO_PAY', consigneePartyId: partyId },
      { paymentType: 'TBB', billTo: 'CONSIGNOR', consignorPartyId: partyId },
      { paymentType: 'TBB', billTo: 'CONSIGNEE', consigneePartyId: partyId },
    ],
  };
}

const route = (b: { originCity: string; destinationCity: string }) =>
  `${b.originCity} → ${b.destinationCity}`;

/**
 * GST bills to customers for one or more of their bilties (docs/PLAN.md 5.11): a credit (TBB)
 * customer's period, or Paid and To Pay bilties when a customer asks for an invoice. A bill
 * copies its bilties' stored amounts; it never recalculates them.
 */
@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly postings: PostingsService,
  ) {}

  /** A customer's bilties that are not on a bill yet, paid or not. */
  async billable(
    user: CurrentUserContext,
    q: { partyId: string; branchId: string; from: string; to: string },
  ): Promise<BillableBilty[]> {
    assertBranchAllowed(user, q.branchId);
    const rows = await this.prisma.bilty.findMany({
      where: this.billableWhere(user.tenantId, q.partyId, q.branchId, q.from, q.to),
      orderBy: [{ biltyDate: 'asc' }, { number: 'asc' }],
      take: 500,
    });
    return rows.map((b) => ({
      id: b.id,
      number: b.number,
      biltyDate: isoDate(b.biltyDate),
      route: route(b),
      packages: b.packages,
      paymentType: b.paymentType,
      grandTotalPaise: b.grandTotalPaise,
      duePaise: Math.max(0, b.balancePaise - b.collectedPaise),
    }));
  }

  private billableWhere(
    tenantId: string,
    partyId: string,
    branchId: string,
    from?: string,
    to?: string,
  ) {
    return {
      tenantId,
      branchId,
      status: { not: 'CANCELLED' },
      invoiceId: null,
      ...billedTo(partyId),
      ...(from && to ? { biltyDate: { gte: new Date(from), lte: new Date(to) } } : {}),
    } satisfies Prisma.BiltyWhereInput;
  }

  async create(user: CurrentUserContext, input: InvoiceInput): Promise<InvoiceDto> {
    for (let attempt = 1; ; attempt++) {
      try {
        const id = await this.prisma.$transaction(async (tx) => {
          assertBranchAllowed(user, input.branchId);
          const profile = await this.settings.ensureDefaults(user.tenantId, tx);
          const branch = await tx.branch.findFirst({
            where: { id: input.branchId, tenantId: user.tenantId },
          });
          if (!branch) throw new NotFoundException('Branch not found');
          const party = await tx.party.findFirst({
            where: { id: input.partyId, tenantId: user.tenantId },
          });
          if (!party) throw new NotFoundException('Customer not found');
          const ids = [...new Set(input.biltyIds)];
          const bilties = await tx.bilty.findMany({
            where: { id: { in: ids }, ...this.billableWhere(user.tenantId, party.id, branch.id) },
          });
          if (bilties.length !== ids.length) {
            throw new BadRequestException(
              'Some of these bilties are already on a bill, cancelled, or not billed to this customer',
            );
          }
          const owed = (b: (typeof bilties)[number]) =>
            Math.max(0, b.balancePaise - b.collectedPaise);

          const fy = financialYear(input.invoiceDate);
          const seq = await tx.invoiceSequence.upsert({
            where: { tenantId_branchId_fy: { tenantId: user.tenantId, branchId: branch.id, fy } },
            create: { tenantId: user.tenantId, branchId: branch.id, fy, lastSeq: 1 },
            update: { lastSeq: { increment: 1 } },
          });
          const number = `${profile.tenantCode}/${branch.code}/INV/${fy}/${String(seq.lastSeq).padStart(4, '0')}`;
          const sum = (f: (b: (typeof bilties)[number]) => number) =>
            bilties.reduce((s, b) => s + f(b), 0);
          const due = new Date(`${input.invoiceDate}T00:00:00Z`);
          due.setUTCDate(due.getUTCDate() + input.dueInDays);
          const me = await tx.user.findUnique({
            where: { id: user.userId },
            select: { name: true },
          });

          const invoice = await tx.invoice.create({
            data: {
              tenantId: user.tenantId,
              branchId: branch.id,
              fy,
              seq: seq.lastSeq,
              number,
              partyId: party.id,
              invoiceDate: new Date(input.invoiceDate),
              dueDate: due,
              periodFrom: new Date(input.periodFrom),
              periodTo: new Date(input.periodTo),
              notes: input.notes ?? null,
              subtotalPaise: sum((b) => b.subtotalPaise),
              cgstPaise: sum((b) => b.cgstPaise),
              sgstPaise: sum((b) => b.sgstPaise),
              utgstPaise: sum((b) => b.utgstPaise),
              igstPaise: sum((b) => b.igstPaise),
              totalTaxPaise: sum((b) => b.totalTaxPaise),
              grandTotalPaise: sum((b) => b.grandTotalPaise),
              advancePaise: sum((b) => b.advancePaise),
              billedPaise: sum(owed),
              createdById: user.userId,
              createdByName: me?.name ?? null,
              lines: {
                create: bilties.map((b) => ({
                  biltyId: b.id,
                  billedPaise: owed(b),
                })),
              },
            },
          });
          await tx.bilty.updateMany({
            where: { id: { in: ids } },
            data: { invoiceId: invoice.id },
          });
          // Bilties already paid make a bill that is settled from the start.
          await refreshInvoiceStatus(tx, invoice.id);
          await this.record(tx, user, 'invoice.created', invoice.id, {
            number,
            party: party.name,
            bilties: ids.length,
            billedPaise: invoice.billedPaise,
          });
          return invoice.id;
        });
        return this.get(user, id);
      } catch (error) {
        const race =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          String(error.meta?.target ?? error.message).includes('InvoiceSequence');
        if (!race || attempt >= 2) throw error;
      }
    }
  }

  async list(
    user: CurrentUserContext,
    q: { status?: InvoiceStatus; partyId?: string; fy?: string },
  ): Promise<InvoiceListItem[]> {
    const rows = await this.prisma.invoice.findMany({
      where: {
        tenantId: user.tenantId,
        ...branchScope(user.branchIds),
        ...(q.status ? { status: q.status } : {}),
        ...(q.partyId ? { partyId: q.partyId } : {}),
        ...(q.fy ? { fy: q.fy } : {}),
      },
      include: { lines: { select: { biltyId: true } } },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    const parties = await this.prisma.party.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.partyId))] } },
      select: { id: true, name: true },
    });
    const bilties = await this.prisma.bilty.findMany({
      where: { id: { in: rows.flatMap((r) => r.lines.map((l) => l.biltyId)) } },
      select: { id: true, balancePaise: true, collectedPaise: true },
    });
    const now = today();
    return rows.map((r) => {
      const due =
        r.status === 'CANCELLED'
          ? 0
          : r.lines.reduce((s, l) => {
              const b = bilties.find((x) => x.id === l.biltyId);
              return s + (b ? Math.max(0, b.balancePaise - b.collectedPaise) : 0);
            }, 0);
      return {
        id: r.id,
        number: r.number,
        status: r.status,
        partyName: parties.find((p) => p.id === r.partyId)?.name ?? '',
        invoiceDate: isoDate(r.invoiceDate),
        dueDate: isoDate(r.dueDate),
        bilties: r.lines.length,
        billedPaise: r.billedPaise,
        duePaise: due,
        overdue: r.status !== 'CANCELLED' && due > 0 && isoDate(r.dueDate) < now,
      };
    });
  }

  async get(user: CurrentUserContext, id: string): Promise<InvoiceDto> {
    const inv = await this.prisma.invoice.findFirst({
      where: { id, tenantId: user.tenantId, ...branchScope(user.branchIds) },
      include: { lines: true },
    });
    if (!inv) throw new NotFoundException('Bill not found');
    const [branch, party, bilties, collections] = await Promise.all([
      this.prisma.branch.findUniqueOrThrow({
        where: { id: inv.branchId },
        select: { id: true, code: true, name: true, gstin: true, stateCode: true },
      }),
      this.prisma.party.findUniqueOrThrow({
        where: { id: inv.partyId },
        select: { id: true, name: true, address: true, gstin: true, mobile: true, email: true },
      }),
      this.prisma.bilty.findMany({ where: { id: { in: inv.lines.map((l) => l.biltyId) } } }),
      this.prisma.collection.findMany({
        where: { invoiceId: inv.id, cancelledAt: null },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const notesPaise =
      inv.status === 'CANCELLED'
        ? 0
        : await invoiceNotesPaise(this.prisma as unknown as Db, inv.id);
    const lines = inv.lines
      .map((l) => {
        const b = bilties.find((x) => x.id === l.biltyId);
        if (!b) return null;
        return {
          biltyId: b.id,
          number: b.number,
          biltyDate: isoDate(b.biltyDate),
          route: route(b),
          consignorName: b.consignorName,
          consigneeName: b.consigneeName,
          packages: b.packages,
          paymentType: b.paymentType,
          chargeableWeightGrams: b.chargeableWeightGrams,
          subtotalPaise: b.subtotalPaise,
          totalTaxPaise: b.totalTaxPaise,
          grandTotalPaise: b.grandTotalPaise,
          advancePaise: b.advancePaise,
          billedPaise: l.billedPaise,
          collectedPaise: b.collectedPaise,
        };
      })
      .filter((l): l is NonNullable<typeof l> => !!l)
      .sort((a, b) => a.biltyDate.localeCompare(b.biltyDate) || a.number.localeCompare(b.number));
    const due =
      inv.status === 'CANCELLED'
        ? 0
        : bilties.reduce((s, b) => s + Math.max(0, b.balancePaise - b.collectedPaise), 0);
    // One payment against the bill is split over its bilties; group the parts by receipt.
    const byReceipt = new Map<string, InvoiceDto['payments'][number]>();
    for (const c of collections) {
      const key = c.receiptNumber ?? c.id;
      const p = byReceipt.get(key);
      if (p) {
        p.amountPaise += c.amountPaise;
        p.tdsPaise += c.tdsPaise;
      } else {
        byReceipt.set(key, {
          receiptNumber: c.receiptNumber,
          receivedOn: isoDate(c.receivedOn),
          amountPaise: c.amountPaise,
          tdsPaise: c.tdsPaise,
          mode: c.mode,
          reference: c.reference,
          firstCollectionId: c.id,
        });
      }
    }
    return {
      id: inv.id,
      number: inv.number,
      status: inv.status,
      branch,
      party,
      invoiceDate: isoDate(inv.invoiceDate),
      dueDate: isoDate(inv.dueDate),
      periodFrom: isoDate(inv.periodFrom),
      periodTo: isoDate(inv.periodTo),
      notes: inv.notes,
      lines,
      totals: {
        subtotalPaise: inv.subtotalPaise,
        cgstPaise: inv.cgstPaise,
        sgstPaise: inv.sgstPaise,
        utgstPaise: inv.utgstPaise,
        igstPaise: inv.igstPaise,
        totalTaxPaise: inv.totalTaxPaise,
        grandTotalPaise: inv.grandTotalPaise,
        advancePaise: inv.advancePaise,
        billedPaise: inv.billedPaise,
        notesPaise,
        receivedPaise: inv.billedPaise + notesPaise - due,
        duePaise: due,
      },
      createdAt: inv.createdAt.toISOString(),
      createdByName: inv.createdByName,
      cancelledAt: inv.cancelledAt?.toISOString() ?? null,
      cancelReason: inv.cancelReason,
      payments: [...byReceipt.values()],
    };
  }

  /**
   * Money received against a bill. It settles the bilties oldest first, as payments on each
   * bilty that share one receipt number. TDS is counted on the first bilties settled.
   */
  async pay(user: CurrentUserContext, id: string, input: InvoicePaymentInput): Promise<InvoiceDto> {
    await this.prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.findFirst({
        where: { id, tenantId: user.tenantId, ...branchScope(user.branchIds) },
        include: { lines: true },
      });
      if (!inv) throw new NotFoundException('Bill not found');
      if (inv.status === 'CANCELLED') throw new BadRequestException('This bill is cancelled');
      const bilties = await tx.bilty.findMany({
        where: { id: { in: inv.lines.map((l) => l.biltyId) } },
        orderBy: [{ biltyDate: 'asc' }, { number: 'asc' }],
      });
      const settles = input.amountPaise + input.tdsPaise;
      const due = await invoiceDue(tx, inv.id);
      if (settles > due) {
        throw new BadRequestException(
          `That is more than the ${formatInr(due)} still due on this bill`,
        );
      }
      const split = allocateOldestFirst(
        bilties.map((b) => ({
          id: b.id,
          owedPaise: Math.max(0, b.balancePaise - b.collectedPaise),
        })),
        settles,
      );
      const receiptNumber = await nextReceiptNumber(
        tx,
        user.tenantId,
        inv.branchId,
        input.receivedOn,
      );
      const me = await tx.user.findUnique({ where: { id: user.userId }, select: { name: true } });
      let tdsLeft = input.tdsPaise;
      for (const b of bilties) {
        const part = split.get(b.id);
        if (!part) continue;
        const tds = Math.min(tdsLeft, part);
        tdsLeft -= tds;
        const made = await tx.collection.create({
          data: {
            tenantId: user.tenantId,
            receiptNumber,
            invoiceId: inv.id,
            biltyId: b.id,
            branchId: b.branchId,
            amountPaise: part - tds,
            tdsPaise: tds,
            mode: input.mode,
            reference: input.reference ?? null,
            collectedBy: 'OFFICE',
            receivedOn: new Date(input.receivedOn),
            note: input.note ?? `Against ${inv.number}`,
            createdById: user.userId,
            createdByName: me?.name ?? null,
          },
        });
        await this.postings.sync(
          tx,
          { tenantId: user.tenantId, userId: user.userId },
          'COLLECTION',
          made.id,
        );
        await tx.bilty.update({
          where: { id: b.id },
          data: { collectedPaise: { increment: part } },
        });
      }
      await refreshInvoiceStatus(tx, inv.id);
      await this.record(tx, user, 'invoice.payment', inv.id, {
        number: inv.number,
        receiptNumber,
        amountPaise: input.amountPaise,
        tdsPaise: input.tdsPaise,
        mode: input.mode,
      });
    });
    return this.get(user, id);
  }

  /** Only while nothing has been received against it. Its bilties can be billed again. */
  async cancel(user: CurrentUserContext, id: string, reason: string): Promise<InvoiceDto> {
    await this.prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.findFirst({
        where: { id, tenantId: user.tenantId, ...branchScope(user.branchIds) },
      });
      if (!inv) throw new NotFoundException('Bill not found');
      if (inv.status === 'CANCELLED')
        throw new BadRequestException('This bill is already cancelled');
      const paid = await tx.collection.count({ where: { invoiceId: id, cancelledAt: null } });
      if (paid) {
        throw new BadRequestException(
          'Money has been received against this bill; cancel those payments first',
        );
      }
      await tx.bilty.updateMany({ where: { invoiceId: id }, data: { invoiceId: null } });
      await tx.invoice.update({
        where: { id },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason },
      });
      await this.record(tx, user, 'invoice.cancelled', id, { number: inv.number, reason });
    });
    return this.get(user, id);
  }

  private async record(tx: Db, user: CurrentUserContext, action: string, id: string, data: object) {
    await this.audit.record(
      {
        tenantId: user.tenantId,
        actorUserId: user.userId,
        action,
        entityType: 'Invoice',
        entityId: id,
        data: toJson(data),
      },
      tx,
    );
  }
}
