import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  EXPENSE_GROUPS,
  type ExpenseHeadsDto,
  type ReconciliationDto,
  TALLY_GROUPS,
  TALLY_VOUCHER_TYPES,
  type TdsRegisterDto,
} from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';

const n = (v: bigint | number) => Number(v);
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** Paise as Tally's rupees: "1234.50", "-80.00". */
export function tallyAmount(paise: number): string {
  const abs = Math.abs(paise);
  return `${paise < 0 ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}
export function xml(text: string | null | undefined): string {
  return (text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Bank reconciliation, expenses by head, the TDS register and the Tally export
 * (docs/PLAN.md 5.11, 3I-3c).
 */
@Injectable()
export class BooksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /* ----- Bank reconciliation ----- */

  async reconciliation(
    user: CurrentUserContext,
    ledgerId: string,
    asOn: string,
  ): Promise<ReconciliationDto> {
    const ledger = await this.prisma.ledger.findFirst({
      where: { id: ledgerId, tenantId: user.tenantId },
    });
    if (!ledger) throw new NotFoundException('Ledger not found');
    if (ledger.group !== 'BANK') throw new BadRequestException('Only bank accounts are reconciled');
    const lines = await this.prisma.voucherLine.findMany({
      where: { ledgerId, voucher: { tenantId: user.tenantId, date: { lte: new Date(asOn) } } },
      include: { voucher: true },
      orderBy: [{ voucher: { date: 'asc' } }, { voucher: { createdAt: 'asc' } }],
    });
    const opening = n(ledger.openingBalancePaise);
    const move = (l: (typeof lines)[number]) => n(l.debitPaise) - n(l.creditPaise);
    const isCleared = (l: (typeof lines)[number]) => l.clearedOn && isoDate(l.clearedOn) <= asOn;
    const monthAgo = new Date(new Date(asOn).getTime() - 31 * 24 * 60 * 60 * 1000);
    return {
      ledger: { id: ledger.id, name: ledger.name },
      asOn,
      bookBalancePaise: opening + lines.reduce((s, l) => s + move(l), 0),
      bankBalancePaise: opening + lines.filter(isCleared).reduce((s, l) => s + move(l), 0),
      uncleared: lines
        .filter((l) => !isCleared(l))
        .map((l) => ({
          lineId: l.id,
          voucherId: l.voucherId,
          number: l.voucher.number,
          date: isoDate(l.voucher.date),
          narration: l.voucher.narration,
          reference: l.voucher.reference,
          debitPaise: n(l.debitPaise),
          creditPaise: n(l.creditPaise),
        })),
      cleared: lines
        .filter((l) => isCleared(l) && (l.clearedOn as Date) >= monthAgo)
        .reverse()
        .map((l) => ({
          lineId: l.id,
          voucherId: l.voucherId,
          number: l.voucher.number,
          date: isoDate(l.voucher.date),
          clearedOn: isoDate(l.clearedOn as Date),
          narration: l.voucher.narration,
          debitPaise: n(l.debitPaise),
          creditPaise: n(l.creditPaise),
        })),
    };
  }

  /** Marks the date the bank shows an entry, or clears it again. */
  async clearLine(
    user: CurrentUserContext,
    lineId: string,
    clearedOn: string | null,
  ): Promise<void> {
    const line = await this.prisma.voucherLine.findFirst({
      where: { id: lineId, voucher: { tenantId: user.tenantId } },
      include: { voucher: true, ledger: true },
    });
    if (!line) throw new NotFoundException('Entry not found');
    if (line.ledger.group !== 'BANK')
      throw new BadRequestException('Only bank entries are reconciled');
    if (clearedOn && clearedOn < isoDate(line.voucher.date)) {
      throw new BadRequestException('The bank cannot show an entry before its date');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.voucherLine.update({
        where: { id: lineId },
        data: { clearedOn: clearedOn ? new Date(clearedOn) : null },
      });
      await this.audit.record(
        {
          tenantId: user.tenantId,
          actorUserId: user.userId,
          action: 'voucher.bank_cleared',
          entityType: 'Voucher',
          entityId: line.voucherId,
          data: toJson({ number: line.voucher.number, clearedOn }),
        },
        tx,
      );
    });
  }

  /* ----- Reports ----- */

  async expenseHeads(user: CurrentUserContext, from: string, to: string): Promise<ExpenseHeadsDto> {
    const ledgers = await this.prisma.ledger.findMany({
      where: { tenantId: user.tenantId, group: { in: [...EXPENSE_GROUPS] } },
    });
    const sums = await this.prisma.voucherLine.groupBy({
      by: ['ledgerId'],
      where: {
        ledgerId: { in: ledgers.map((l) => l.id) },
        voucher: { tenantId: user.tenantId, date: { gte: new Date(from), lte: new Date(to) } },
      },
      _sum: { debitPaise: true, creditPaise: true },
    });
    const rows = ledgers
      .map((l) => {
        const s = sums.find((x) => x.ledgerId === l.id);
        return {
          ledgerId: l.id,
          name: l.name,
          group: l.group,
          amountPaise: s ? n(s._sum.debitPaise ?? 0n) - n(s._sum.creditPaise ?? 0n) : 0,
        };
      })
      .filter((r) => r.amountPaise !== 0)
      .sort((a, b) => b.amountPaise - a.amountPaise);
    return { from, to, rows, totalPaise: rows.reduce((s, r) => s + r.amountPaise, 0) };
  }

  /** TDS customers deducted when paying, for claiming it against Form 26AS. */
  async tdsRegister(user: CurrentUserContext, from: string, to: string): Promise<TdsRegisterDto> {
    const rows = await this.prisma.collection.findMany({
      where: {
        tenantId: user.tenantId,
        cancelledAt: null,
        tdsPaise: { gt: 0 },
        receivedOn: { gte: new Date(from), lte: new Date(to) },
      },
      include: { bilty: true },
      orderBy: { receivedOn: 'asc' },
    });
    const out = rows.map((c) => {
      const consignee = c.bilty.billTo === 'CONSIGNEE';
      return {
        collectionId: c.id,
        receivedOn: isoDate(c.receivedOn),
        receiptNumber: c.receiptNumber,
        biltyId: c.biltyId,
        biltyNumber: c.bilty.number,
        customer: consignee ? c.bilty.consigneeName : c.bilty.consignorName,
        gstin: consignee ? c.bilty.consigneeGstin : c.bilty.consignorGstin,
        amountPaise: c.amountPaise,
        tdsPaise: c.tdsPaise,
      };
    });
    return { from, to, rows: out, tdsPaise: out.reduce((s, r) => s + r.tdsPaise, 0) };
  }

  /* ----- Tally ----- */

  /**
   * Ledgers and vouchers in a period as Tally XML (Gateway of Tally → Import → Masters, then
   * Vouchers). Ledgers carry their Tally name and group; debits are negative, as Tally expects.
   */
  async tallyXml(
    user: CurrentUserContext,
    kind: 'masters' | 'vouchers',
    from: string,
    to: string,
    company?: string,
  ): Promise<string> {
    const [ledgers, vouchers] = await Promise.all([
      this.prisma.ledger.findMany({ where: { tenantId: user.tenantId }, orderBy: { name: 'asc' } }),
      this.prisma.voucher.findMany({
        where: { tenantId: user.tenantId, date: { gte: new Date(from), lte: new Date(to) } },
        include: { lines: { orderBy: { sortOrder: 'asc' } } },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);
    const used = new Set(vouchers.flatMap((v) => v.lines.map((l) => l.ledgerId)));
    const nameOf = new Map(ledgers.map((l) => [l.id, l.tallyName ?? l.name]));
    const masters = ledgers
      .filter((l) => used.has(l.id) || n(l.openingBalancePaise) !== 0)
      .map(
        (l) => `  <TALLYMESSAGE xmlns:UDF="TallyUDF">
   <LEDGER NAME="${xml(nameOf.get(l.id))}" ACTION="Create">
    <NAME.LIST><NAME>${xml(nameOf.get(l.id))}</NAME></NAME.LIST>
    <PARENT>${xml(TALLY_GROUPS[l.group])}</PARENT>
    <OPENINGBALANCE>${tallyAmount(-n(l.openingBalancePaise))}</OPENINGBALANCE>${
      l.group === 'BANK' && l.bankAccountNumber
        ? `\n    <BANKDETAILS>${xml(l.bankAccountNumber)}</BANKDETAILS>${l.bankIfsc ? `\n    <IFSCODE>${xml(l.bankIfsc)}</IFSCODE>` : ''}`
        : ''
    }
   </LEDGER>
  </TALLYMESSAGE>`,
      );
    const entries = vouchers.map((v) => {
      const type = TALLY_VOUCHER_TYPES[v.type];
      const lines = v.lines
        .map((l) => {
          const debit = n(l.debitPaise);
          const credit = n(l.creditPaise);
          return `    <ALLLEDGERENTRIES.LIST>
     <LEDGERNAME>${xml(nameOf.get(l.ledgerId))}</LEDGERNAME>
     <ISDEEMEDPOSITIVE>${debit > 0 ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
     <AMOUNT>${tallyAmount(debit > 0 ? -debit : credit)}</AMOUNT>
    </ALLLEDGERENTRIES.LIST>`;
        })
        .join('\n');
      return `  <TALLYMESSAGE xmlns:UDF="TallyUDF">
   <VOUCHER VCHTYPE="${xml(type)}" ACTION="Create">
    <DATE>${isoDate(v.date).replace(/-/g, '')}</DATE>
    <VOUCHERTYPENAME>${xml(type)}</VOUCHERTYPENAME>
    <VOUCHERNUMBER>${xml(v.number)}</VOUCHERNUMBER>${v.reference ? `\n    <REFERENCE>${xml(v.reference)}</REFERENCE>` : ''}
    <NARRATION>${xml(v.narration)}</NARRATION>
    <PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>
${lines}
   </VOUCHER>
  </TALLYMESSAGE>`;
    });
    const envelope = (report: string, body: string[]) => `<ENVELOPE>
 <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>
 <BODY>
  <IMPORTDATA>
   <REQUESTDESC>
    <REPORTNAME>${report}</REPORTNAME>${company ? `\n    <STATICVARIABLES><SVCURRENTCOMPANY>${xml(company)}</SVCURRENTCOMPANY></STATICVARIABLES>` : ''}
   </REQUESTDESC>
   <REQUESTDATA>
${body.join('\n')}
   </REQUESTDATA>
  </IMPORTDATA>
 </BODY>
</ENVELOPE>`;
    await this.audit.record({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      action: 'accounts.tally_export',
      entityType: 'Voucher',
      entityId: undefined,
      data: toJson({ kind, from, to, ledgers: masters.length, vouchers: entries.length }),
    });
    // One envelope per file: import the masters first, so Tally knows every ledger.
    const body =
      kind === 'masters' ? envelope('All Masters', masters) : envelope('Vouchers', entries);
    return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Railivo export for Tally, ${from} to ${to}: ${kind}. -->\n${body}\n`;
  }
}
