import { Injectable } from '@nestjs/common';
import { type VoucherType, voucherTotals } from '@railivo/shared';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AccountsService } from './accounts.service';

type Db = Prisma.TransactionClient;

/** Operations that make their own vouchers (docs/PLAN.md 5.11, decision 0019). */
export const POSTING_SOURCES = [
  'BILTY',
  'BILTY_ADVANCE',
  'COLLECTION',
  'REMITTANCE',
  'LOADING_CHARGE',
  'LOADING_PAYMENT',
  'NOTE',
  'LOAD_LEASE',
  'COMMISSION',
  'COMMISSION_PAYMENT',
  'WALLET_ENTRY',
] as const;
export type PostingSource = (typeof POSTING_SOURCES)[number];

interface Line {
  ledgerId: string;
  debitPaise: number;
  creditPaise: number;
}
interface Wanted {
  type: VoucherType;
  date: string;
  narration: string;
  reference: string | null;
  branchId: string | null;
  lines: Line[];
}

const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const dr = (ledgerId: string, paise: number): Line => ({
  ledgerId,
  debitPaise: paise,
  creditPaise: 0,
});
const cr = (ledgerId: string, paise: number): Line => ({
  ledgerId,
  debitPaise: 0,
  creditPaise: paise,
});

/** Same ledgers and amounts, whatever the order. */
function sameLines(a: Line[], b: Line[]) {
  const key = (ls: Line[]) =>
    ls
      .filter((l) => l.debitPaise || l.creditPaise)
      .map((l) => `${l.ledgerId}:${l.debitPaise}:${l.creditPaise}`)
      .sort()
      .join('|');
  return key(a) === key(b);
}

/**
 * Keeps the accounts book in step with operations. `sync` works out the voucher a record should
 * have now (or none, once it is cancelled) and compares it with the one it has: unchanged is
 * left alone, changed is reversed and posted again, cancelled is reversed. Called inside the
 * operation's own transaction, and for past records by `syncAll`.
 */
@Injectable()
export class PostingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
  ) {}

  async sync(
    tx: Db,
    actor: { tenantId: string; userId: string | null },
    source: PostingSource,
    id: string,
  ): Promise<'posted' | 'reversed' | 'unchanged'> {
    const wanted = await this.wanted(tx, actor.tenantId, source, id);
    const current = await tx.voucher.findFirst({
      where: {
        tenantId: actor.tenantId,
        source: 'AUTO',
        sourceType: source,
        sourceId: id,
        reversalOfId: null,
        reversedBy: null,
      },
      include: { lines: true },
    });
    if (current && wanted) {
      const same =
        current.type === wanted.type &&
        isoDate(current.date) === wanted.date &&
        sameLines(
          current.lines.map((l) => ({
            ledgerId: l.ledgerId,
            debitPaise: Number(l.debitPaise),
            creditPaise: Number(l.creditPaise),
          })),
          wanted.lines,
        );
      if (same) return 'unchanged';
    }
    if (!current && !wanted) return 'unchanged';
    if (current) {
      // Dated today, or the voucher's own date if that is later.
      const date = isoDate(current.date) > today() ? isoDate(current.date) : today();
      await this.accounts.post(tx, actor, {
        type: current.type,
        date,
        narration: `Reversal of ${current.number}: ${wanted ? 'changed' : 'cancelled'} in operations`,
        reference: current.reference,
        branchId: current.branchId,
        source: 'AUTO',
        sourceType: source,
        sourceId: id,
        reversalOfId: current.id,
        lines: current.lines.map((l) => ({
          ledgerId: l.ledgerId,
          debitPaise: Number(l.creditPaise),
          creditPaise: Number(l.debitPaise),
        })),
      });
    }
    if (wanted) {
      await this.accounts.post(tx, actor, {
        ...wanted,
        source: 'AUTO',
        sourceType: source,
        sourceId: id,
      });
      return 'posted';
    }
    return 'reversed';
  }

  /** Posts every past record that has no voucher yet; safe to run again. */
  async syncAll(actor: { tenantId: string; userId: string | null }) {
    const t = actor.tenantId;
    await this.accounts.ensureLedgers(t);
    const ids = async (source: PostingSource): Promise<string[]> => {
      switch (source) {
        case 'BILTY':
        case 'BILTY_ADVANCE':
          return (
            await this.prisma.bilty.findMany({ where: { tenantId: t }, select: { id: true } })
          ).map((r) => r.id);
        case 'COLLECTION':
          return (
            await this.prisma.collection.findMany({ where: { tenantId: t }, select: { id: true } })
          ).map((r) => r.id);
        case 'REMITTANCE':
          return (
            await this.prisma.remittance.findMany({ where: { tenantId: t }, select: { id: true } })
          ).map((r) => r.id);
        case 'LOADING_CHARGE':
          return (
            await this.prisma.loadingCharge.findMany({
              where: { tenantId: t },
              select: { id: true },
            })
          ).map((r) => r.id);
        case 'LOADING_PAYMENT':
          return (
            await this.prisma.loadingPayment.findMany({
              where: { tenantId: t },
              select: { id: true },
            })
          ).map((r) => r.id);
        case 'NOTE':
          return (
            await this.prisma.biltyNote.findMany({ where: { tenantId: t }, select: { id: true } })
          ).map((r) => r.id);
        case 'LOAD_LEASE':
          return (
            await this.prisma.load.findMany({
              where: { tenantId: t, leaseholderId: { not: null } },
              select: { id: true },
            })
          ).map((r) => r.id);
        case 'COMMISSION':
          return (
            await this.prisma.commission.findMany({ where: { tenantId: t }, select: { id: true } })
          ).map((r) => r.id);
        case 'COMMISSION_PAYMENT':
          return (
            await this.prisma.commissionPayment.findMany({
              where: { tenantId: t },
              select: { id: true },
            })
          ).map((r) => r.id);
        case 'WALLET_ENTRY':
          return (
            await this.prisma.walletEntry.findMany({ where: { tenantId: t }, select: { id: true } })
          ).map((r) => r.id);
      }
    };
    const counts = { posted: 0, reversed: 0, unchanged: 0 };
    for (const source of POSTING_SOURCES) {
      for (const id of await ids(source)) {
        const result = await this.prisma.$transaction((tx) => this.sync(tx, actor, source, id));
        counts[result]++;
      }
    }
    return counts;
  }

  /* ----- What each record should post ----- */

  private async wanted(
    tx: Db,
    tenantId: string,
    source: PostingSource,
    id: string,
  ): Promise<Wanted | null> {
    switch (source) {
      case 'BILTY':
        return this.sales(tx, tenantId, id);
      case 'BILTY_ADVANCE':
        return this.advance(tx, tenantId, id);
      case 'COLLECTION':
        return this.collection(tx, tenantId, id);
      case 'REMITTANCE':
        return this.remittance(tx, tenantId, id);
      case 'LOADING_CHARGE':
        return this.loadingCharge(tx, tenantId, id);
      case 'LOADING_PAYMENT':
        return this.loadingPayment(tx, tenantId, id);
      case 'NOTE':
        return this.note(tx, tenantId, id);
      case 'LOAD_LEASE':
        return this.loadLease(tx, tenantId, id);
      case 'COMMISSION':
        return this.commission(tx, tenantId, id);
      case 'COMMISSION_PAYMENT':
        return this.commissionPayment(tx, tenantId, id);
      case 'WALLET_ENTRY':
        return this.walletEntry(tx, tenantId, id);
    }
  }

  /**
   * Money put into a wallet is held for the agent or customer, on their own ledger (decision
   * 0067); money given back clears it. Paying a bilty from the wallet needs no voucher: the
   * bilty's sale is already on the same ledger.
   */
  private async walletEntry(tx: Db, tenantId: string, id: string): Promise<Wanted | null> {
    const e = await tx.walletEntry.findFirst({
      where: { id, tenantId },
      include: { wallet: true },
    });
    if (!e || e.cancelledAt || e.kind === 'SPEND' || !e.mode || e.amountPaise === 0) return null;
    const holder = (
      await this.accounts.ledgerFor(
        tx,
        tenantId,
        e.wallet.partyId ? { partyId: e.wallet.partyId } : { agentId: e.wallet.agentId as string },
      )
    ).id;
    const money = await this.money(tx, tenantId, e.mode);
    const paise = Math.abs(e.amountPaise);
    const into = e.amountPaise > 0;
    return {
      type: into ? 'RECEIPT' : 'PAYMENT',
      date: isoDate(e.entryDate),
      narration: `Wallet ${into ? 'top-up' : 'money given back'}${e.note ? `: ${e.note}` : ''}`,
      reference: e.reference,
      branchId: null,
      lines: into ? [dr(money, paise), cr(holder, paise)] : [dr(holder, paise), cr(money, paise)],
    };
  }

  /** Who a commission is owed to: the agent's own ledger, or what staff are owed together. */
  private commissionPayable(tx: Db, tenantId: string, payee: string, payeeId: string) {
    return payee === 'STAFF'
      ? this.sys(tx, tenantId, 'STAFF_COMMISSION_PAYABLE')
      : this.agent(tx, tenantId, payeeId);
  }

  /** A commission earned on delivery is an expense owed to its earner (decision 0065). */
  private async commission(tx: Db, tenantId: string, id: string): Promise<Wanted | null> {
    const c = await tx.commission.findFirst({
      where: { id, tenantId },
      include: { bilty: { select: { number: true } } },
    });
    if (!c || c.amountPaise <= 0) return null;
    return {
      type: 'JOURNAL',
      date: c.earnedAt.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
      narration: `Commission to ${c.earnerName} on bilty ${c.bilty.number} (${c.rateText})`,
      reference: c.bilty.number,
      branchId: c.branchId,
      lines: [
        dr(await this.sys(tx, tenantId, 'COMMISSION'), c.amountPaise),
        cr(
          await this.commissionPayable(
            tx,
            tenantId,
            c.earner === 'STAFF' ? 'STAFF' : 'AGENT',
            c.earnerId,
          ),
          c.amountPaise,
        ),
      ],
    };
  }

  /** Paying commissions clears what was owed; a cancelled payment posts nothing. */
  private async commissionPayment(tx: Db, tenantId: string, id: string): Promise<Wanted | null> {
    const p = await tx.commissionPayment.findFirst({ where: { id, tenantId } });
    if (!p || p.cancelledAt || p.amountPaise <= 0) return null;
    return {
      type: 'PAYMENT',
      date: isoDate(p.paidOn),
      narration: `Commission paid to ${p.payeeName}${p.note ? `: ${p.note}` : ''}`,
      reference: p.reference,
      branchId: null,
      lines: [
        dr(await this.commissionPayable(tx, tenantId, p.payee, p.payeeId), p.amountPaise),
        cr(await this.money(tx, tenantId, p.mode), p.amountPaise),
      ],
    };
  }

  /**
   * A load on a leaseholder's lease owes them its MR amount (decision 0032): lease charges are an
   * expense, the leaseholder is owed. Paying them is an ordinary payment voucher to their ledger.
   */
  private async loadLease(tx: Db, tenantId: string, id: string): Promise<Wanted | null> {
    const l = await tx.load.findFirst({ where: { id, tenantId } });
    if (
      !l ||
      l.status === 'CANCELLED' ||
      l.bookingType !== 'LEASE' ||
      !l.leaseholderId ||
      !l.mrAmountPaise ||
      l.mrAmountPaise <= 0
    ) {
      return null;
    }
    const holder = await tx.leaseholder.findFirst({
      where: { id: l.leaseholderId, tenantId },
      select: { name: true },
    });
    const day = l.departureDate ?? l.loadedAt ?? l.createdAt;
    return {
      type: 'JOURNAL',
      date: isoDate(day),
      narration: `Lease for ${l.number}${l.trainNumber ? `, train ${l.trainNumber}` : ''}, ${holder?.name ?? 'leaseholder'}`,
      reference: l.mrNumber,
      branchId: l.branchId,
      lines: [
        dr(await this.sys(tx, tenantId, 'LEASE_CHARGES'), l.mrAmountPaise),
        cr(
          (await this.accounts.ledgerFor(tx, tenantId, { leaseholderId: l.leaseholderId })).id,
          l.mrAmountPaise,
        ),
      ],
    };
  }

  private sys(tx: Db, tenantId: string, key: string) {
    return this.accounts.systemLedger(tx, tenantId, key).then((l) => l.id);
  }

  /** Cash for cash; the bank ledger for UPI, transfers, cheques and the rest. */
  private money(tx: Db, tenantId: string, mode: string) {
    return this.sys(tx, tenantId, mode === 'CASH' ? 'CASH' : 'BANK');
  }

  /** The party the bilty is billed to, or Walk-in customers if not a saved customer. */
  private async customer(
    tx: Db,
    tenantId: string,
    b: { billTo: string; consignorPartyId: string | null; consigneePartyId: string | null },
  ) {
    const partyId = b.billTo === 'CONSIGNEE' ? b.consigneePartyId : b.consignorPartyId;
    if (!partyId) return this.sys(tx, tenantId, 'WALK_IN');
    return (await this.accounts.ledgerFor(tx, tenantId, { partyId })).id;
  }

  private async agent(tx: Db, tenantId: string, agentId: string) {
    return (await this.accounts.ledgerFor(tx, tenantId, { agentId })).id;
  }

  /** A bilty is a sale: the billed party owes the total; freight, charges and GST are credited. */
  private async sales(tx: Db, tenantId: string, id: string): Promise<Wanted | null> {
    const b = await tx.bilty.findFirst({ where: { id, tenantId } });
    if (!b || b.status === 'CANCELLED' || b.grandTotalPaise <= 0) return null;
    const lines: Line[] = [dr(await this.customer(tx, tenantId, b), b.grandTotalPaise)];
    const credit = async (key: string, paise: number) => {
      if (paise > 0) lines.push(cr(await this.sys(tx, tenantId, key), paise));
      if (paise < 0) lines.push(dr(await this.sys(tx, tenantId, key), -paise));
    };
    await credit('FREIGHT', b.freightPaise);
    await credit('OTHER_CHARGES', b.chargesTotalPaise);
    await credit('CGST_OUT', b.cgstPaise);
    await credit('SGST_OUT', b.sgstPaise);
    await credit('UTGST_OUT', b.utgstPaise);
    await credit('IGST_OUT', b.igstPaise);
    await credit('ROUND_OFF', b.roundOffPaise);
    if (!voucherTotals(lines).balanced) return null;
    const party = b.billTo === 'CONSIGNEE' ? b.consigneeName : b.consignorName;
    return {
      type: 'SALES',
      date: isoDate(b.biltyDate),
      narration: `Bilty ${b.number}, ${b.originCity} → ${b.destinationCity}, billed to ${party}`,
      reference: b.number,
      branchId: b.branchId,
      lines,
    };
  }

  /** Advance taken in cash at booking. */
  private async advance(tx: Db, tenantId: string, id: string): Promise<Wanted | null> {
    const b = await tx.bilty.findFirst({ where: { id, tenantId } });
    if (!b || b.status === 'CANCELLED' || b.advancePaise <= 0) return null;
    return {
      type: 'RECEIPT',
      date: isoDate(b.biltyDate),
      narration: `Advance at booking, bilty ${b.number}`,
      reference: b.number,
      branchId: b.branchId,
      lines: [
        dr(await this.sys(tx, tenantId, 'CASH'), b.advancePaise),
        cr(await this.customer(tx, tenantId, b), b.advancePaise),
      ],
    };
  }

  /**
   * Money received on a bilty. At the office it goes to cash or bank. With an agent, the agent
   * owes it until they send it, less their service charge (an expense). TDS goes to TDS receivable.
   */
  private async collection(tx: Db, tenantId: string, id: string): Promise<Wanted | null> {
    const c = await tx.collection.findFirst({ where: { id, tenantId }, include: { bilty: true } });
    if (!c || c.cancelledAt) return null;
    const settles = c.amountPaise + c.tdsPaise;
    if (settles <= 0) return null;
    const lines: Line[] = [cr(await this.customer(tx, tenantId, c.bilty), settles)];
    if (c.tdsPaise > 0) lines.push(dr(await this.sys(tx, tenantId, 'TDS_RECEIVABLE'), c.tdsPaise));
    const byAgent = c.collectedBy === 'AGENT' && c.agentId;
    if (byAgent) {
      const owed = c.amountPaise - c.serviceChargePaise;
      if (owed > 0) lines.push(dr(await this.agent(tx, tenantId, c.agentId as string), owed));
      if (c.serviceChargePaise > 0) {
        lines.push(dr(await this.sys(tx, tenantId, 'AGENT_COMMISSION'), c.serviceChargePaise));
      }
    } else if (c.amountPaise > 0) {
      lines.push(dr(await this.money(tx, tenantId, c.mode), c.amountPaise));
    }
    return {
      type: byAgent ? 'JOURNAL' : 'RECEIPT',
      date: isoDate(c.receivedOn),
      narration: `${byAgent ? 'Collected by agent' : 'Received'} on bilty ${c.bilty.number}${c.receiptNumber ? `, receipt ${c.receiptNumber}` : ''}`,
      reference: c.reference ?? c.receiptNumber,
      branchId: c.branchId,
      lines,
    };
  }

  /** An agent sends the To Pay money they collected. */
  private async remittance(tx: Db, tenantId: string, id: string): Promise<Wanted | null> {
    const r = await tx.remittance.findFirst({ where: { id, tenantId }, include: { agent: true } });
    if (!r || r.cancelledAt || r.amountPaise <= 0) return null;
    return {
      type: 'RECEIPT',
      date: isoDate(r.receivedOn),
      narration: `Remittance from ${r.agent.name}`,
      reference: r.reference,
      branchId: null,
      lines: [
        dr(await this.money(tx, tenantId, r.mode), r.amountPaise),
        cr(await this.agent(tx, tenantId, r.agentId), r.amountPaise),
      ],
    };
  }

  /** An approved loading charge is an expense owed to the loading agent. */
  private async loadingCharge(tx: Db, tenantId: string, id: string): Promise<Wanted | null> {
    const c = await tx.loadingCharge.findFirst({
      where: { id, tenantId },
      include: { agent: true },
    });
    if (c?.status !== 'APPROVED' || c.amountPaise <= 0) return null;
    return {
      type: 'JOURNAL',
      date: isoDate(c.chargedOn),
      narration: `${c.type}, ${c.agent.name}${c.note ? `: ${c.note}` : ''}`,
      reference: null,
      branchId: c.branchId,
      lines: [
        dr(await this.sys(tx, tenantId, 'LOADING_CHARGES'), c.amountPaise),
        cr(await this.agent(tx, tenantId, c.agentId), c.amountPaise),
      ],
    };
  }

  /** Paying a loading agent clears what they are owed. */
  private async loadingPayment(tx: Db, tenantId: string, id: string): Promise<Wanted | null> {
    const p = await tx.loadingPayment.findFirst({
      where: { id, tenantId },
      include: { agent: true },
    });
    if (!p || p.cancelledAt || p.amountPaise <= 0) return null;
    return {
      type: 'PAYMENT',
      date: isoDate(p.paidOn),
      narration: `Loading charges paid to ${p.agent.name}`,
      reference: p.reference,
      branchId: null,
      lines: [
        dr(await this.agent(tx, tenantId, p.agentId), p.amountPaise),
        cr(await this.money(tx, tenantId, p.mode), p.amountPaise),
      ],
    };
  }

  /** A credit note takes back freight and GST from the billed party; a debit note adds them. */
  private async note(tx: Db, tenantId: string, id: string): Promise<Wanted | null> {
    const n = await tx.biltyNote.findFirst({ where: { id, tenantId }, include: { bilty: true } });
    if (!n || n.cancelledAt || n.totalPaise <= 0) return null;
    const credit = n.kind === 'CREDIT';
    const side = (ledgerId: string, paise: number) =>
      credit ? dr(ledgerId, paise) : cr(ledgerId, paise);
    const lines: Line[] = [];
    const add = async (key: string, paise: number) => {
      if (paise > 0) lines.push(side(await this.sys(tx, tenantId, key), paise));
    };
    await add('FREIGHT', n.taxablePaise);
    await add('CGST_OUT', n.cgstPaise);
    await add('SGST_OUT', n.sgstPaise);
    await add('UTGST_OUT', n.utgstPaise);
    await add('IGST_OUT', n.igstPaise);
    const party = await this.customer(tx, tenantId, n.bilty);
    lines.push(credit ? cr(party, n.totalPaise) : dr(party, n.totalPaise));
    return {
      type: credit ? 'CREDIT_NOTE' : 'DEBIT_NOTE',
      date: isoDate(n.noteDate),
      narration: `${credit ? 'Credit' : 'Debit'} note ${n.number} on bilty ${n.bilty.number}: ${n.reason}`,
      reference: n.number,
      branchId: n.branchId,
      lines,
    };
  }
}
