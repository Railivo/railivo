import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  agentRoom,
  type BiltyWalletDto,
  formatInr,
  outstandingPaise,
  type PaymentMode,
  type WalletCreditInput,
  type WalletDto,
  type WalletEntryKind,
  type WalletHolder,
  type WalletPaymentInput,
  type WalletSummaryDto,
  type WalletTopUpInput,
  walletAvailable,
} from '@railivo/shared';
import { branchScope } from '../access/access.service';
import { PostingsService } from '../accounts/postings.service';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { refreshInvoiceStatus } from '../invoices/billing';
import { PrismaService } from '../prisma/prisma.service';

type Db = Prisma.TransactionClient | PrismaService;
type WalletRow = Prisma.WalletGetPayload<object>;

const holderKey = (holder: WalletHolder) => (holder === 'PARTY' ? 'partyId' : 'agentId');

/**
 * Wallets for agents and customers (decision 0067): money they keep with the office, with the
 * credit the office allows. The balance moves only with an entry, in the same transaction.
 */
@Injectable()
export class WalletsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly postings: PostingsService,
  ) {}

  /* ---------- Reading ---------- */

  /** Every wallet the company has, with what can still be spent. */
  async list(tenantId: string, holder?: WalletHolder): Promise<WalletSummaryDto[]> {
    const rows = await this.prisma.wallet.findMany({
      where: { tenantId, ...(holder ? { holder } : {}) },
      take: 1000,
    });
    const names = await this.names(this.prisma, tenantId, rows);
    return rows
      .map((w) => this.summary(w, names.get(w.partyId ?? w.agentId ?? '') ?? ''))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** One holder's wallet and its latest entries; an empty one if they have none yet. */
  async get(tenantId: string, holder: WalletHolder, holderId: string): Promise<WalletDto> {
    const name = await this.holderName(this.prisma, tenantId, holder, holderId);
    const wallet = await this.prisma.wallet.findFirst({
      where: { tenantId, [holderKey(holder)]: holderId },
    });
    const entries = wallet
      ? await this.prisma.walletEntry.findMany({
          where: { walletId: wallet.id },
          orderBy: { createdAt: 'desc' },
          take: 200,
        })
      : [];
    const bilties = await this.prisma.bilty.findMany({
      where: {
        tenantId,
        id: { in: entries.map((e) => e.biltyId).filter((v): v is string => !!v) },
      },
      select: { id: true, number: true },
    });
    const base = wallet
      ? this.summary(wallet, name)
      : {
          holder,
          holderId,
          name,
          balancePaise: 0,
          creditLimitPaise: null,
          availablePaise: 0,
        };
    const agent =
      holder === 'AGENT'
        ? await (async () => {
            const heldPaise = await this.agentHeld(this.prisma, tenantId, holderId);
            return {
              heldPaise,
              roomPaise: agentRoom(base.balancePaise, base.creditLimitPaise, heldPaise),
            };
          })()
        : undefined;
    return {
      ...base,
      ...(agent ? { agent } : {}),
      entries: entries.map((e) => ({
        id: e.id,
        kind: e.kind as WalletEntryKind,
        amountPaise: e.amountPaise,
        entryDate: e.entryDate.toISOString().slice(0, 10),
        mode: e.mode as PaymentMode | null,
        reference: e.reference,
        note: e.note,
        bilty: bilties.find((b) => b.id === e.biltyId) ?? null,
        createdByName: e.createdByName,
        createdAt: e.createdAt.toISOString(),
        cancelledAt: e.cancelledAt?.toISOString() ?? null,
        cancelReason: e.cancelReason,
      })),
    };
  }

  /* ---------- Money in and out ---------- */

  /**
   * Money added to the wallet, or given back out of it. Given back can't take it below zero: the
   * credit allowed is for bilties, not for paying out. Posted to the accounts book; audited.
   */
  async topUp(user: CurrentUserContext, input: WalletTopUpInput): Promise<WalletDto> {
    await this.prisma.$transaction(async (tx) => {
      const wallet = await this.walletFor(tx, user.tenantId, input.holder, input.holderId);
      const signed = input.kind === 'REFUND' ? -input.amountPaise : input.amountPaise;
      await this.move(tx, wallet.id, signed, input.kind === 'REFUND' ? 0 : null);
      const entry = await tx.walletEntry.create({
        data: {
          tenantId: user.tenantId,
          walletId: wallet.id,
          kind: input.kind,
          amountPaise: signed,
          entryDate: new Date(input.entryDate),
          mode: input.mode,
          reference: input.reference ?? null,
          note: input.note ?? null,
          createdById: user.userId,
          createdByName: await this.me(tx, user),
        },
      });
      await this.postings.sync(
        tx,
        { tenantId: user.tenantId, userId: user.userId },
        'WALLET_ENTRY',
        entry.id,
      );
      await this.record(tx, user, `wallet.${input.kind.toLowerCase()}`, entry.id, {
        holder: input.holder,
        holderId: input.holderId,
        amountPaise: signed,
        mode: input.mode,
      });
    });
    return this.get(user.tenantId, input.holder, input.holderId);
  }

  /** How far below zero the wallet may go (Accounts: Full). Audited with the old value. */
  async setCredit(user: CurrentUserContext, input: WalletCreditInput): Promise<WalletDto> {
    await this.prisma.$transaction(async (tx) => {
      const wallet = await this.walletFor(tx, user.tenantId, input.holder, input.holderId);
      await tx.wallet.update({
        where: { id: wallet.id },
        data: { creditLimitPaise: input.creditLimitPaise },
      });
      await this.record(tx, user, 'wallet.credit_changed', wallet.id, {
        holder: input.holder,
        holderId: input.holderId,
        before: wallet.creditLimitPaise,
        after: input.creditLimitPaise,
      });
    });
    return this.get(user.tenantId, input.holder, input.holderId);
  }

  /**
   * Cancels a mistaken top-up or refund; it stays on record and its voucher is reversed. A top-up
   * already spent beyond the credit allowed can't be cancelled.
   */
  async cancel(user: CurrentUserContext, id: string, reason: string): Promise<WalletDto> {
    const done = await this.prisma.$transaction(async (tx) => {
      const entry = await tx.walletEntry.findFirst({
        where: { id, tenantId: user.tenantId },
        include: { wallet: true },
      });
      if (!entry) throw new NotFoundException('Entry not found');
      if (entry.cancelledAt) throw new BadRequestException('This entry is already cancelled');
      if (entry.kind === 'SPEND') {
        throw new BadRequestException('A payment for a bilty is undone from the bilty');
      }
      const { count } = await tx.walletEntry.updateMany({
        where: { id, cancelledAt: null },
        data: { cancelledAt: new Date(), cancelReason: reason },
      });
      if (!count) throw new BadRequestException('This entry is already cancelled');
      await this.move(
        tx,
        entry.walletId,
        -entry.amountPaise,
        -(entry.wallet.creditLimitPaise ?? 0),
      );
      await this.postings.sync(
        tx,
        { tenantId: user.tenantId, userId: user.userId },
        'WALLET_ENTRY',
        id,
      );
      await this.record(tx, user, 'wallet.entry_cancelled', id, {
        kind: entry.kind,
        amountPaise: entry.amountPaise,
        reason,
      });
      return entry.wallet;
    });
    const holder = done.holder as WalletHolder;
    return this.get(user.tenantId, holder, (done.partyId ?? done.agentId) as string);
  }

  /* ---------- Agents' credit limit (decision 0069) ---------- */

  /** To Pay cash an agent holds: what they collected and have not yet sent to the office. */
  async agentHeld(db: Db, tenantId: string, agentId: string): Promise<number> {
    const sum = await db.collection.aggregate({
      where: { tenantId, agentId, collectedBy: 'AGENT', cancelledAt: null },
      _sum: { agentDuePaise: true, remittedPaise: true },
    });
    return Math.max(0, (sum._sum.agentDuePaise ?? 0) - (sum._sum.remittedPaise ?? 0));
  }

  /**
   * Refuses an agent's new collection that would take the cash they hold beyond their wallet
   * plus their credit limit. Nothing is checked when no limit is set.
   */
  async assertAgentRoom(
    tx: Prisma.TransactionClient,
    tenantId: string,
    agentId: string,
    addingPaise: number,
  ): Promise<void> {
    if (addingPaise <= 0) return;
    const wallet = await tx.wallet.findFirst({ where: { tenantId, agentId } });
    if (!wallet || wallet.creditLimitPaise === null) return;
    const held = await this.agentHeld(tx, tenantId, agentId);
    const room = agentRoom(wallet.balancePaise, wallet.creditLimitPaise, held) ?? 0;
    if (addingPaise > room) {
      throw new BadRequestException(
        `You already hold ${formatInr(held)} of To Pay money; your limit lets you hold ${formatInr(Math.max(0, wallet.balancePaise + wallet.creditLimitPaise))}. Send money to the office first.`,
      );
    }
  }

  /* ---------- Paying bilties (decision 0068) ---------- */

  /**
   * The wallet that can pay a bilty: its billed customer's, when that is a saved customer. Office
   * users see bilties of their branches; a portal user only bilties billed to them.
   */
  async forBilty(
    user: CurrentUserContext,
    biltyId: string,
    portalPartyId?: string,
  ): Promise<BiltyWalletDto | null> {
    const b = await this.findBilty(this.prisma, user, biltyId, portalPartyId);
    const partyId = billedPartyOf(b);
    if (!partyId) return null;
    const name = await this.holderName(this.prisma, user.tenantId, 'PARTY', partyId);
    const wallet = await this.prisma.wallet.findFirst({
      where: { tenantId: user.tenantId, partyId },
    });
    const payments = await this.prisma.walletEntry.findMany({
      where: { tenantId: user.tenantId, biltyId: b.id, kind: 'SPEND' },
      orderBy: { createdAt: 'desc' },
    });
    return {
      partyId,
      name,
      duePaise: outstandingPaise(b),
      availablePaise: wallet ? walletAvailable(wallet.balancePaise, wallet.creditLimitPaise) : 0,
      payments: payments.map((p) => ({
        id: p.id,
        amountPaise: -p.amountPaise,
        createdAt: p.createdAt.toISOString(),
        createdByName: p.createdByName,
        cancelledAt: p.cancelledAt?.toISOString() ?? null,
      })),
    };
  }

  /**
   * Pays what is due on a bilty (or less) from its billed customer's wallet, within the credit
   * allowed. The bilty counts it as received; no voucher is needed, because the bilty's sale and
   * the money added sit on the same customer ledger. Audited.
   */
  async payBilty(
    user: CurrentUserContext,
    biltyId: string,
    input: WalletPaymentInput,
    portalPartyId?: string,
  ): Promise<BiltyWalletDto | null> {
    await this.prisma.$transaction(async (tx) => {
      const b = await this.findBilty(tx, user, biltyId, portalPartyId);
      const partyId = billedPartyOf(b);
      if (!partyId) {
        throw new BadRequestException('This bilty is not billed to a saved customer with a wallet');
      }
      const due = outstandingPaise(b);
      if (due <= 0) throw new BadRequestException('Nothing is due on this bilty');
      const amount = input.amountPaise ?? due;
      if (amount > due)
        throw new BadRequestException('That is more than what is due on this bilty');
      const wallet = await this.walletFor(tx, user.tenantId, 'PARTY', partyId);
      await this.move(tx, wallet.id, -amount, -(wallet.creditLimitPaise ?? 0));
      const entry = await tx.walletEntry.create({
        data: {
          tenantId: user.tenantId,
          walletId: wallet.id,
          kind: 'SPEND',
          amountPaise: -amount,
          entryDate: new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })),
          biltyId: b.id,
          createdById: user.userId,
          createdByName: await this.me(tx, user),
        },
      });
      await tx.bilty.update({
        where: { id: b.id },
        data: { collectedPaise: { increment: amount } },
      });
      await refreshInvoiceStatus(tx, b.invoiceId);
      await this.record(tx, user, 'wallet.spend', entry.id, {
        bilty: b.number,
        partyId,
        amountPaise: amount,
        by: portalPartyId ? 'CUSTOMER' : 'OFFICE',
      });
    });
    return this.forBilty(user, biltyId, portalPartyId);
  }

  /* ---------- Paying a whole bill (decision 0070) ---------- */

  /** A bill's customer's wallet, and what is still due on the bill. */
  async forInvoice(
    user: CurrentUserContext,
    invoiceId: string,
    portalPartyId?: string,
  ): Promise<BiltyWalletDto> {
    const { invoice, bilties } = await this.findInvoice(
      this.prisma,
      user,
      invoiceId,
      portalPartyId,
    );
    const wallet = await this.prisma.wallet.findFirst({
      where: { tenantId: user.tenantId, partyId: invoice.partyId },
    });
    return {
      partyId: invoice.partyId,
      name: await this.holderName(this.prisma, user.tenantId, 'PARTY', invoice.partyId),
      duePaise: bilties.reduce((s, b) => s + outstandingPaise(b), 0),
      availablePaise: wallet ? walletAvailable(wallet.balancePaise, wallet.creditLimitPaise) : 0,
      payments: [],
    };
  }

  /**
   * Pays everything still due on a bill from its customer's wallet, within their credit: one
   * entry per bilty, so a bilty's payment can still be undone on its own. All or nothing.
   */
  async payInvoice(
    user: CurrentUserContext,
    invoiceId: string,
    portalPartyId?: string,
  ): Promise<BiltyWalletDto> {
    await this.prisma.$transaction(async (tx) => {
      const { invoice, bilties } = await this.findInvoice(tx, user, invoiceId, portalPartyId);
      const due = bilties.map((b) => ({ b, due: outstandingPaise(b) })).filter((x) => x.due > 0);
      const total = due.reduce((s, x) => s + x.due, 0);
      if (total <= 0) throw new BadRequestException('Nothing is due on this bill');
      const wallet = await this.walletFor(tx, user.tenantId, 'PARTY', invoice.partyId);
      await this.move(tx, wallet.id, -total, -(wallet.creditLimitPaise ?? 0));
      const name = await this.me(tx, user);
      const day = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }));
      for (const { b, due: amount } of due) {
        await tx.walletEntry.create({
          data: {
            tenantId: user.tenantId,
            walletId: wallet.id,
            kind: 'SPEND',
            amountPaise: -amount,
            entryDate: day,
            biltyId: b.id,
            note: `Bill ${invoice.number}`,
            createdById: user.userId,
            createdByName: name,
          },
        });
        await tx.bilty.update({
          where: { id: b.id },
          data: { collectedPaise: { increment: amount } },
        });
      }
      await refreshInvoiceStatus(tx, invoice.id);
      await this.record(tx, user, 'wallet.spend_bill', invoice.id, {
        bill: invoice.number,
        partyId: invoice.partyId,
        amountPaise: total,
        bilties: due.length,
        by: portalPartyId ? 'CUSTOMER' : 'OFFICE',
      });
    });
    return this.forInvoice(user, invoiceId, portalPartyId);
  }

  private async findInvoice(db: Db, user: CurrentUserContext, id: string, portalPartyId?: string) {
    const invoice = await db.invoice.findFirst({
      where: {
        id,
        tenantId: user.tenantId,
        status: { not: 'CANCELLED' },
        ...(portalPartyId ? { partyId: portalPartyId } : branchScope(user.branchIds)),
      },
      include: { lines: { select: { biltyId: true } } },
    });
    if (!invoice) throw new NotFoundException('Bill not found');
    const bilties = await db.bilty.findMany({
      where: {
        tenantId: user.tenantId,
        id: { in: invoice.lines.map((l) => l.biltyId) },
        status: { not: 'CANCELLED' },
      },
      select: { id: true, balancePaise: true, collectedPaise: true },
    });
    return { invoice, bilties };
  }

  /** Undoes a wallet payment for a bilty: the money goes back to the wallet and is due again. */
  async undoBiltyPayment(user: CurrentUserContext, entryId: string, reason: string) {
    const biltyId = await this.prisma.$transaction(async (tx) => {
      const e = await tx.walletEntry.findFirst({
        where: { id: entryId, tenantId: user.tenantId, kind: 'SPEND' },
      });
      if (!e?.biltyId) throw new NotFoundException('Wallet payment not found');
      const b = await this.findBilty(tx, user, e.biltyId);
      const { count } = await tx.walletEntry.updateMany({
        where: { id: entryId, cancelledAt: null },
        data: { cancelledAt: new Date(), cancelReason: reason },
      });
      if (!count) throw new BadRequestException('This payment is already undone');
      await this.move(tx, e.walletId, -e.amountPaise, null);
      await tx.bilty.update({
        where: { id: b.id },
        data: { collectedPaise: { decrement: -e.amountPaise } },
      });
      await refreshInvoiceStatus(tx, b.invoiceId);
      await this.record(tx, user, 'wallet.spend_undone', entryId, {
        bilty: b.number,
        amountPaise: -e.amountPaise,
        reason,
      });
      return b.id;
    });
    return this.forBilty(user, biltyId);
  }

  private async findBilty(db: Db, user: CurrentUserContext, id: string, portalPartyId?: string) {
    const b = await db.bilty.findFirst({
      where: {
        id,
        tenantId: user.tenantId,
        status: { not: 'CANCELLED' },
        ...(portalPartyId
          ? {
              OR: [
                { billTo: 'CONSIGNOR', consignorPartyId: portalPartyId },
                { billTo: 'CONSIGNEE', consigneePartyId: portalPartyId },
              ],
            }
          : branchScope(user.branchIds)),
      },
      select: {
        id: true,
        number: true,
        billTo: true,
        consignorPartyId: true,
        consigneePartyId: true,
        balancePaise: true,
        collectedPaise: true,
        invoiceId: true,
      },
    });
    if (!b) throw new NotFoundException('Bilty not found');
    return b;
  }

  /* ---------- Own wallets ---------- */

  /** The logged-in customer's or agent's own wallet. */
  async mine(user: CurrentUserContext, holder: WalletHolder): Promise<WalletDto> {
    const me = await this.prisma.user.findFirst({
      where: { id: user.userId, tenantId: user.tenantId },
      select: { partyId: true, agentId: true },
    });
    const id = holder === 'PARTY' ? me?.partyId : me?.agentId;
    if (!id) {
      throw new ForbiddenException(
        holder === 'PARTY'
          ? 'Your login is not linked to a customer'
          : 'Your login is not linked to an agent',
      );
    }
    return this.get(user.tenantId, holder, id);
  }

  /* ---------- Helpers ---------- */

  /**
   * Moves the balance by `by`. When taking money out, it must stay at or above `floor` (0, or
   * minus the credit allowed); checked in the same statement, so two at once can't overdraw it.
   */
  async move(tx: Prisma.TransactionClient, walletId: string, by: number, floor: number | null) {
    if (by >= 0 || floor === null) {
      await tx.wallet.update({
        where: { id: walletId },
        data: { balancePaise: { increment: by } },
      });
      return;
    }
    const { count } = await tx.wallet.updateMany({
      where: { id: walletId, balancePaise: { gte: floor - by } },
      data: { balancePaise: { increment: by } },
    });
    if (!count) {
      throw new BadRequestException(
        floor === 0
          ? 'There is not enough in the wallet'
          : 'That would take the wallet beyond the credit allowed',
      );
    }
  }

  /** The holder's wallet, made if missing, after checking the holder is this company's. */
  async walletFor(
    tx: Prisma.TransactionClient,
    tenantId: string,
    holder: WalletHolder,
    holderId: string,
  ): Promise<WalletRow> {
    await this.holderName(tx, tenantId, holder, holderId);
    const key = holderKey(holder);
    return tx.wallet.upsert({
      where:
        key === 'partyId'
          ? { tenantId_partyId: { tenantId, partyId: holderId } }
          : { tenantId_agentId: { tenantId, agentId: holderId } },
      create: { tenantId, holder, [key]: holderId },
      update: {},
    });
  }

  private async holderName(db: Db, tenantId: string, holder: WalletHolder, id: string) {
    const row =
      holder === 'PARTY'
        ? await db.party.findFirst({ where: { id, tenantId }, select: { name: true } })
        : await db.agent.findFirst({ where: { id, tenantId }, select: { name: true } });
    if (!row)
      throw new NotFoundException(holder === 'PARTY' ? 'Customer not found' : 'Agent not found');
    return row.name;
  }

  private async names(db: Db, tenantId: string, rows: WalletRow[]) {
    const ids = (pick: (w: WalletRow) => string | null) =>
      rows.map(pick).filter((v): v is string => !!v);
    const [parties, agents] = await Promise.all([
      db.party.findMany({
        where: { tenantId, id: { in: ids((w) => w.partyId) } },
        select: { id: true, name: true },
      }),
      db.agent.findMany({
        where: { tenantId, id: { in: ids((w) => w.agentId) } },
        select: { id: true, name: true },
      }),
    ]);
    return new Map([...parties, ...agents].map((r) => [r.id, r.name]));
  }

  private summary(w: WalletRow, name: string): WalletSummaryDto {
    return {
      holder: w.holder as WalletHolder,
      holderId: (w.partyId ?? w.agentId) as string,
      name,
      balancePaise: w.balancePaise,
      creditLimitPaise: w.creditLimitPaise,
      availablePaise: walletAvailable(w.balancePaise, w.creditLimitPaise),
    };
  }

  private async me(db: Db, user: CurrentUserContext) {
    const me = await db.user.findFirst({ where: { id: user.userId }, select: { name: true } });
    return me?.name ?? null;
  }

  private record(
    tx: Prisma.TransactionClient,
    user: CurrentUserContext,
    action: string,
    id: string,
    data: object,
  ) {
    return this.audit.record(
      {
        tenantId: user.tenantId,
        actorUserId: user.userId,
        action,
        entityType: 'Wallet',
        entityId: id,
        data: toJson(data),
      },
      tx,
    );
  }
}

/** The saved customer a bilty is billed to, if any. */
function billedPartyOf(b: {
  billTo: string;
  consignorPartyId: string | null;
  consigneePartyId: string | null;
}): string | null {
  return b.billTo === 'CONSIGNOR' ? b.consignorPartyId : b.consigneePartyId;
}
