import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  financialYear,
  type LedgerDto,
  type LedgerGroup,
  type LedgerInput,
  type LedgerOption,
  type LedgerStatementDto,
  MANUAL_LEDGER_GROUPS,
  type ManualVoucherType,
  type TrialBalanceDto,
  VOUCHER_TYPE_CODES,
  type VoucherDto,
  type VoucherInput,
  type VoucherType,
  voucherProblem,
  voucherTotals,
} from '@railivo/shared';
import { AuditService, toJson } from '../audit/audit.service';
import type { CurrentUserContext } from '../auth/auth.types';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

type Db = Prisma.TransactionClient;
type LedgerRow = Prisma.LedgerGetPayload<object>;
type VoucherRow = Prisma.VoucherGetPayload<{
  include: {
    lines: { include: { ledger: { select: { name: true; group: true } } } };
    reversalOf: { select: { id: true; number: true } };
    reversedBy: { select: { id: true; number: true } };
  };
}>;

const voucherInclude = {
  lines: {
    include: { ledger: { select: { name: true, group: true } } },
    orderBy: { sortOrder: 'asc' },
  },
  reversalOf: { select: { id: true, number: true } },
  reversedBy: { select: { id: true, number: true } },
} satisfies Prisma.VoucherInclude;

const n = (v: bigint | number) => Number(v);
const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** Every company starts with these ledgers (docs/PLAN.md 5.11). */
const DEFAULT_LEDGERS: { name: string; group: LedgerGroup; systemKey?: string }[] = [
  { name: 'Cash', group: 'CASH', systemKey: 'CASH' },
  // Where UPI, transfers and cheques go until they are moved to the right bank (rename it).
  { name: 'Bank account', group: 'BANK', systemKey: 'BANK' },
  { name: 'Freight income', group: 'DIRECT_INCOME', systemKey: 'FREIGHT' },
  { name: 'Other charges income', group: 'DIRECT_INCOME', systemKey: 'OTHER_CHARGES' },
  { name: 'Output CGST', group: 'DUTIES_TAXES', systemKey: 'CGST_OUT' },
  { name: 'Output SGST', group: 'DUTIES_TAXES', systemKey: 'SGST_OUT' },
  { name: 'Output UTGST', group: 'DUTIES_TAXES', systemKey: 'UTGST_OUT' },
  { name: 'Output IGST', group: 'DUTIES_TAXES', systemKey: 'IGST_OUT' },
  { name: 'TDS receivable', group: 'CURRENT_ASSET', systemKey: 'TDS_RECEIVABLE' },
  { name: 'Round off', group: 'INDIRECT_EXPENSE', systemKey: 'ROUND_OFF' },
  { name: 'Agent service charges', group: 'DIRECT_EXPENSE', systemKey: 'AGENT_COMMISSION' },
  { name: 'Loading charges', group: 'DIRECT_EXPENSE', systemKey: 'LOADING_CHARGES' },
  { name: 'Lease charges', group: 'DIRECT_EXPENSE', systemKey: 'LEASE_CHARGES' },
  // Commission on delivered bilties, and what staff are owed of it (decision 0065).
  { name: 'Commission', group: 'DIRECT_EXPENSE', systemKey: 'COMMISSION' },
  {
    name: 'Staff commission payable',
    group: 'CURRENT_LIABILITY',
    systemKey: 'STAFF_COMMISSION_PAYABLE',
  },
  { name: 'Walk-in customers', group: 'CUSTOMER', systemKey: 'WALK_IN' },
  { name: 'Capital account', group: 'CAPITAL', systemKey: 'CAPITAL' },
  { name: 'Suspense', group: 'SUSPENSE', systemKey: 'SUSPENSE' },
  // Expense and income heads anyone can rename, add to or stop using.
  { name: 'Office rent', group: 'INDIRECT_EXPENSE' },
  { name: 'Salaries and wages', group: 'INDIRECT_EXPENSE' },
  { name: 'Fuel and conveyance', group: 'INDIRECT_EXPENSE' },
  { name: 'Electricity', group: 'INDIRECT_EXPENSE' },
  { name: 'Telephone and internet', group: 'INDIRECT_EXPENSE' },
  { name: 'Printing and stationery', group: 'INDIRECT_EXPENSE' },
  { name: 'Repairs and maintenance', group: 'INDIRECT_EXPENSE' },
  { name: 'Bank charges', group: 'INDIRECT_EXPENSE' },
  { name: 'Miscellaneous expenses', group: 'INDIRECT_EXPENSE' },
  { name: 'Interest received', group: 'INDIRECT_INCOME' },
  { name: 'Other income', group: 'INDIRECT_INCOME' },
];

/**
 * The accounts book (docs/PLAN.md 5.11, 3I-3): ledgers, balanced vouchers that are never
 * deleted (only reversed), and the books built from them. `post` is also how operations will
 * make their own vouchers (3I-3b).
 */
@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /* ----- Ledgers ----- */

  /** Makes the default ledgers the first time the accounts book is used. */
  async ensureLedgers(tenantId: string, db: Db = this.prisma) {
    const cash = await db.ledger.findFirst({ where: { tenantId, systemKey: 'CASH' } });
    if (cash) return;
    await db.ledger.createMany({
      data: DEFAULT_LEDGERS.map((l) => ({
        tenantId,
        name: l.name,
        group: l.group,
        systemKey: l.systemKey ?? null,
      })),
      skipDuplicates: true,
    });
  }

  /** One of Railivo's own ledgers, made if missing (e.g. a company from before it existed). */
  async systemLedger(db: Db, tenantId: string, systemKey: string): Promise<LedgerRow> {
    const found = await db.ledger.findFirst({ where: { tenantId, systemKey } });
    if (found) return found;
    const spec = DEFAULT_LEDGERS.find((l) => l.systemKey === systemKey);
    if (!spec) throw new Error(`Unknown system ledger ${systemKey}`);
    let name = spec.name;
    for (let i = 2; await db.ledger.findFirst({ where: { tenantId, name } }); i++) {
      name = `${spec.name} ${i}`;
    }
    return db.ledger.create({ data: { tenantId, name, group: spec.group, systemKey } });
  }

  /** Signed balances (debit minus credit) of every ledger, from vouchers up to a date. */
  private async movements(tenantId: string, opts: { before?: string; upTo?: string } = {}) {
    const date =
      opts.before || opts.upTo
        ? {
            date: {
              ...(opts.before ? { lt: new Date(opts.before) } : {}),
              ...(opts.upTo ? { lte: new Date(opts.upTo) } : {}),
            },
          }
        : {};
    const rows = await this.prisma.voucherLine.groupBy({
      by: ['ledgerId'],
      where: { voucher: { tenantId, ...date } },
      _sum: { debitPaise: true, creditPaise: true },
    });
    return new Map(
      rows.map((r) => [r.ledgerId, n(r._sum.debitPaise ?? 0n) - n(r._sum.creditPaise ?? 0n)]),
    );
  }

  async listLedgers(user: CurrentUserContext): Promise<LedgerDto[]> {
    await this.ensureLedgers(user.tenantId);
    const [rows, moves] = await Promise.all([
      this.prisma.ledger.findMany({
        where: { tenantId: user.tenantId },
        orderBy: [{ group: 'asc' }, { name: 'asc' }],
      }),
      this.movements(user.tenantId),
    ]);
    return rows.map((l) => this.toLedgerDto(l, n(l.openingBalancePaise) + (moves.get(l.id) ?? 0)));
  }

  /** Ledgers to choose on a voucher, with customers, agents and leaseholders that have none yet. */
  async ledgerOptions(user: CurrentUserContext): Promise<LedgerOption[]> {
    await this.ensureLedgers(user.tenantId);
    const t = user.tenantId;
    const [ledgers, parties, agents, leaseholders] = await Promise.all([
      this.prisma.ledger.findMany({ where: { tenantId: t, isActive: true } }),
      this.prisma.party.findMany({ where: { tenantId: t }, select: { id: true, name: true } }),
      this.prisma.agent.findMany({
        where: { tenantId: t, isActive: true },
        select: { id: true, name: true },
      }),
      this.prisma.leaseholder.findMany({
        where: { tenantId: t },
        select: { id: true, name: true },
      }),
    ]);
    const has = (key: 'partyId' | 'agentId' | 'leaseholderId', id: string) =>
      ledgers.some((l) => l[key] === id);
    return [
      ...ledgers.map((l) => ({ id: l.id, name: l.name, group: l.group })),
      ...parties
        .filter((p) => !has('partyId', p.id))
        .map((p) => ({ id: `party:${p.id}`, name: p.name, group: 'CUSTOMER' as const })),
      ...agents
        .filter((a) => !has('agentId', a.id))
        .map((a) => ({ id: `agent:${a.id}`, name: a.name, group: 'SUPPLIER' as const })),
      ...leaseholders
        .filter((l) => !has('leaseholderId', l.id))
        .map((l) => ({ id: `leaseholder:${l.id}`, name: l.name, group: 'SUPPLIER' as const })),
    ].sort((a, b) => a.name.localeCompare(b.name));
  }

  /** A customer's, agent's or leaseholder's ledger, made the first time it is needed. */
  async ledgerFor(
    db: Db,
    tenantId: string,
    who: { partyId?: string; agentId?: string; leaseholderId?: string },
  ): Promise<LedgerRow> {
    const key = who.partyId ? 'partyId' : who.agentId ? 'agentId' : 'leaseholderId';
    const id = (who.partyId ?? who.agentId ?? who.leaseholderId) as string;
    const existing = await db.ledger.findFirst({ where: { tenantId, [key]: id } });
    if (existing) return existing;
    const record =
      key === 'partyId'
        ? await db.party.findFirst({ where: { id, tenantId }, select: { name: true } })
        : key === 'agentId'
          ? await db.agent.findFirst({ where: { id, tenantId }, select: { name: true } })
          : await db.leaseholder.findFirst({ where: { id, tenantId }, select: { name: true } });
    if (!record) throw new NotFoundException('Ledger not found');
    // Ledger names are unique; a customer and an agent may share a name.
    const suffix = key === 'partyId' ? '' : key === 'agentId' ? ' (agent)' : ' (leaseholder)';
    let name = `${record.name}${suffix}`;
    for (let i = 2; await db.ledger.findFirst({ where: { tenantId, name } }); i++) {
      name = `${record.name}${suffix} ${i}`;
    }
    return db.ledger.create({
      data: { tenantId, name, group: key === 'partyId' ? 'CUSTOMER' : 'SUPPLIER', [key]: id },
    });
  }

  /** The ledger of a customer, agent or leaseholder, for opening its statement from its page. */
  async recordLedger(
    user: CurrentUserContext,
    who: { partyId?: string; agentId?: string; leaseholderId?: string },
  ): Promise<{ id: string }> {
    await this.ensureLedgers(user.tenantId);
    const ledger = await this.prisma.$transaction((tx) => this.ledgerFor(tx, user.tenantId, who));
    return { id: ledger.id };
  }

  async createLedger(user: CurrentUserContext, input: LedgerInput): Promise<LedgerDto> {
    if (!MANUAL_LEDGER_GROUPS.includes(input.group)) {
      throw new BadRequestException(
        'Customer and supplier ledgers are made from their records automatically',
      );
    }
    await this.ensureLedgers(user.tenantId);
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.ledger
        .create({ data: { tenantId: user.tenantId, ...this.ledgerData(input) } })
        .catch((e) => this.rethrowName(e));
      await this.record(tx, user, 'ledger.created', 'Ledger', created.id, { name: input.name });
      return created;
    });
    return this.toLedgerDto(row, n(row.openingBalancePaise));
  }

  async updateLedger(user: CurrentUserContext, id: string, input: LedgerInput): Promise<LedgerDto> {
    const before = await this.prisma.ledger.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!before) throw new NotFoundException('Ledger not found');
    const linked = Boolean(
      before.systemKey || before.partyId || before.agentId || before.leaseholderId,
    );
    if (before.group !== input.group) {
      // Railivo's own ledgers and those of customers, agents and leaseholders keep their group.
      if (linked) throw new BadRequestException("This ledger's group is fixed");
      if (!MANUAL_LEDGER_GROUPS.includes(input.group)) {
        throw new BadRequestException('Customer and supplier ledgers come from their records');
      }
    }
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.ledger
        .update({ where: { id }, data: this.ledgerData(input) })
        .catch((e) => this.rethrowName(e));
      await this.record(tx, user, 'ledger.updated', 'Ledger', id, {
        before: { name: before.name, openingBalancePaise: n(before.openingBalancePaise) },
        after: { name: input.name, openingBalancePaise: input.openingBalancePaise },
      });
      return updated;
    });
    const moves = await this.movements(user.tenantId);
    return this.toLedgerDto(row, n(row.openingBalancePaise) + (moves.get(id) ?? 0));
  }

  private ledgerData(input: LedgerInput) {
    return {
      name: input.name,
      group: input.group,
      openingBalancePaise: BigInt(input.openingBalancePaise),
      openingDate: input.openingDate ? new Date(input.openingDate) : null,
      bankName: input.bankName ?? null,
      bankAccountNumber: input.bankAccountNumber ?? null,
      bankIfsc: input.bankIfsc ?? null,
      tallyName: input.tallyName ?? null,
      isActive: input.isActive,
    };
  }

  private rethrowName(e: unknown): never {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new BadRequestException('A ledger with this name already exists');
    }
    throw e;
  }

  /* ----- Vouchers ----- */

  /** A manual voucher, after checking its ledgers and the rules of its type. */
  async createVoucher(user: CurrentUserContext, input: VoucherInput): Promise<VoucherDto> {
    await this.ensureLedgers(user.tenantId);
    const id = await this.prisma.$transaction(async (tx) => {
      const lines = await Promise.all(
        input.lines.map(async (l) => {
          const [kind, recordId] = l.ledgerId.includes(':') ? l.ledgerId.split(':') : [null, null];
          const ledger = kind
            ? await this.ledgerFor(tx, user.tenantId, {
                partyId: kind === 'party' ? (recordId as string) : undefined,
                agentId: kind === 'agent' ? (recordId as string) : undefined,
                leaseholderId: kind === 'leaseholder' ? (recordId as string) : undefined,
              })
            : await tx.ledger.findFirst({ where: { id: l.ledgerId, tenantId: user.tenantId } });
          if (!ledger) throw new NotFoundException('Ledger not found');
          if (!ledger.isActive) throw new BadRequestException(`${ledger.name} is not in use`);
          return {
            ledgerId: ledger.id,
            group: ledger.group,
            debitPaise: l.debitPaise,
            creditPaise: l.creditPaise,
          };
        }),
      );
      const problem = voucherProblem(input.type as ManualVoucherType, lines);
      if (problem) throw new BadRequestException(problem);
      if (input.branchId) {
        const branch = await tx.branch.findFirst({
          where: { id: input.branchId, tenantId: user.tenantId },
        });
        if (!branch) throw new NotFoundException('Branch not found');
      }
      const voucher = await this.post(tx, user, {
        type: input.type,
        date: input.date,
        narration: input.narration,
        reference: input.reference ?? null,
        branchId: input.branchId ?? null,
        lines,
      });
      await this.record(tx, user, 'voucher.created', 'Voucher', voucher.id, {
        number: voucher.number,
        type: input.type,
        totalPaise: voucherTotals(lines).debit,
      });
      return voucher.id;
    });
    return this.getVoucher(user, id);
  }

  /**
   * Writes a balanced voucher with the next number for its type and year. Operations call this
   * inside their own transaction (3I-3b).
   */
  async post(
    tx: Db,
    user: { tenantId: string; userId: string | null },
    v: {
      type: VoucherType;
      date: string;
      narration: string;
      reference?: string | null;
      branchId?: string | null;
      source?: 'MANUAL' | 'AUTO';
      sourceType?: string | null;
      sourceId?: string | null;
      reversalOfId?: string | null;
      lines: { ledgerId: string; debitPaise: number; creditPaise: number }[];
    },
  ) {
    const totals = voucherTotals(v.lines);
    if (!totals.balanced) throw new BadRequestException('Debits and credits must be equal');
    const profile = await this.settings.ensureDefaults(user.tenantId, tx);
    const fy = financialYear(v.date);
    const seq = await tx.voucherSequence.upsert({
      where: { tenantId_fy_type: { tenantId: user.tenantId, fy, type: v.type } },
      create: { tenantId: user.tenantId, fy, type: v.type, lastSeq: 1 },
      update: { lastSeq: { increment: 1 } },
    });
    const me = user.userId
      ? await tx.user.findUnique({ where: { id: user.userId }, select: { name: true } })
      : null;
    return tx.voucher.create({
      data: {
        tenantId: user.tenantId,
        branchId: v.branchId ?? null,
        type: v.type,
        fy,
        seq: seq.lastSeq,
        number: `${profile.tenantCode}/${VOUCHER_TYPE_CODES[v.type]}/${fy}/${String(seq.lastSeq).padStart(4, '0')}`,
        date: new Date(v.date),
        narration: v.narration,
        reference: v.reference ?? null,
        source: v.source ?? 'MANUAL',
        sourceType: v.sourceType ?? null,
        sourceId: v.sourceId ?? null,
        reversalOfId: v.reversalOfId ?? null,
        totalPaise: BigInt(totals.debit),
        createdById: user.userId,
        createdByName: me?.name ?? null,
        lines: {
          create: v.lines.map((l, i) => ({
            ledgerId: l.ledgerId,
            debitPaise: BigInt(l.debitPaise),
            creditPaise: BigInt(l.creditPaise),
            sortOrder: i,
          })),
        },
      },
    });
  }

  /** Corrects a manual voucher with an opposite one; the original stays, marked reversed. */
  async reverseVoucher(
    user: CurrentUserContext,
    id: string,
    input: { reason: string; date?: string },
  ): Promise<VoucherDto> {
    const newId = await this.prisma.$transaction(async (tx) => {
      const v = await tx.voucher.findFirst({
        where: { id, tenantId: user.tenantId },
        include: { lines: { orderBy: { sortOrder: 'asc' } }, reversedBy: true },
      });
      if (!v) throw new NotFoundException('Voucher not found');
      if (v.source !== 'MANUAL') {
        throw new BadRequestException(
          'This voucher was made by an operation; cancel the payment, bill or bilty instead',
        );
      }
      if (v.reversalOfId) throw new BadRequestException('A reversal cannot be reversed');
      if (v.reversedBy) throw new BadRequestException(`Already reversed by ${v.reversedBy.number}`);
      const date = input.date ?? today();
      if (date < isoDate(v.date)) {
        throw new BadRequestException('A reversal cannot be dated before the voucher');
      }
      const reversal = await this.post(tx, user, {
        type: v.type,
        date,
        narration: `Reversal of ${v.number}: ${input.reason}`,
        reference: v.reference,
        branchId: v.branchId,
        reversalOfId: v.id,
        lines: v.lines.map((l) => ({
          ledgerId: l.ledgerId,
          debitPaise: n(l.creditPaise),
          creditPaise: n(l.debitPaise),
        })),
      });
      await this.record(tx, user, 'voucher.reversed', 'Voucher', v.id, {
        number: v.number,
        reversal: reversal.number,
        reason: input.reason,
      });
      return reversal.id;
    });
    return this.getVoucher(user, newId);
  }

  async getVoucher(user: CurrentUserContext, id: string): Promise<VoucherDto> {
    const v = await this.prisma.voucher.findFirst({
      where: { id, tenantId: user.tenantId },
      include: voucherInclude,
    });
    if (!v) throw new NotFoundException('Voucher not found');
    return this.toVoucherDto(v);
  }

  /** The day book: every voucher in a period, oldest first. */
  async dayBook(
    user: CurrentUserContext,
    q: { from: string; to: string; type?: VoucherType },
  ): Promise<VoucherDto[]> {
    const rows = await this.prisma.voucher.findMany({
      where: {
        tenantId: user.tenantId,
        date: { gte: new Date(q.from), lte: new Date(q.to) },
        ...(q.type ? { type: q.type } : {}),
      },
      include: voucherInclude,
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      take: 2000,
    });
    return rows.map((v) => this.toVoucherDto(v));
  }

  /* ----- Books ----- */

  /** A ledger's statement: opening, each voucher with a running balance, and closing. */
  async statement(
    user: CurrentUserContext,
    ledgerId: string,
    from: string,
    to: string,
  ): Promise<LedgerStatementDto> {
    const ledger = await this.prisma.ledger.findFirst({
      where: { id: ledgerId, tenantId: user.tenantId },
    });
    if (!ledger) throw new NotFoundException('Ledger not found');
    const [before, lines, all] = await Promise.all([
      this.movements(user.tenantId, { before: from }),
      this.prisma.voucherLine.findMany({
        where: {
          ledgerId,
          voucher: { tenantId: user.tenantId, date: { gte: new Date(from), lte: new Date(to) } },
        },
        include: {
          voucher: {
            include: {
              lines: { include: { ledger: { select: { name: true } } } },
            },
          },
        },
        orderBy: [{ voucher: { date: 'asc' } }, { voucher: { createdAt: 'asc' } }],
      }),
      this.movements(user.tenantId),
    ]);
    const openingPaise = n(ledger.openingBalancePaise) + (before.get(ledgerId) ?? 0);
    let running = openingPaise;
    let debitPaise = 0;
    let creditPaise = 0;
    const rows = lines.map((l) => {
      const debit = n(l.debitPaise);
      const credit = n(l.creditPaise);
      debitPaise += debit;
      creditPaise += credit;
      running += debit - credit;
      const against = l.voucher.lines
        .filter((x) => x.ledgerId !== ledgerId)
        .map((x) => x.ledger.name);
      return {
        voucherId: l.voucherId,
        number: l.voucher.number,
        type: l.voucher.type,
        date: isoDate(l.voucher.date),
        narration: l.voucher.narration,
        against: [...new Set(against)].join(', '),
        debitPaise: debit,
        creditPaise: credit,
        balancePaise: running,
      };
    });
    return {
      ledger: this.toLedgerDto(ledger, n(ledger.openingBalancePaise) + (all.get(ledgerId) ?? 0)),
      from,
      to,
      openingPaise,
      rows,
      debitPaise,
      creditPaise,
      closingPaise: running,
    };
  }

  /** Every ledger's balance on a date. Debits and credits match when the books are in order. */
  async trialBalance(user: CurrentUserContext, asOn: string): Promise<TrialBalanceDto> {
    await this.ensureLedgers(user.tenantId);
    const [ledgers, moves] = await Promise.all([
      this.prisma.ledger.findMany({ where: { tenantId: user.tenantId } }),
      this.movements(user.tenantId, { upTo: asOn }),
    ]);
    const rows = ledgers
      .map((l) => ({
        ledgerId: l.id,
        name: l.name,
        group: l.group,
        balancePaise: n(l.openingBalancePaise) + (moves.get(l.id) ?? 0),
      }))
      .filter((r) => r.balancePaise !== 0)
      .sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
    const debitPaise = rows
      .filter((r) => r.balancePaise > 0)
      .reduce((s, r) => s + r.balancePaise, 0);
    const creditPaise = -rows
      .filter((r) => r.balancePaise < 0)
      .reduce((s, r) => s + r.balancePaise, 0);
    const openingDifferencePaise = ledgers.reduce((s, l) => s + n(l.openingBalancePaise), 0);
    return { asOn, rows, debitPaise, creditPaise, openingDifferencePaise };
  }

  /* ----- Mapping ----- */

  private toLedgerDto(l: LedgerRow, balancePaise: number): LedgerDto {
    return {
      id: l.id,
      name: l.name,
      group: l.group,
      systemKey: l.systemKey,
      partyId: l.partyId,
      agentId: l.agentId,
      leaseholderId: l.leaseholderId,
      openingBalancePaise: n(l.openingBalancePaise),
      openingDate: l.openingDate ? isoDate(l.openingDate) : null,
      bankName: l.bankName,
      bankAccountNumber: l.bankAccountNumber,
      bankIfsc: l.bankIfsc,
      tallyName: l.tallyName,
      isActive: l.isActive,
      balancePaise,
    };
  }

  private toVoucherDto(v: VoucherRow): VoucherDto {
    return {
      id: v.id,
      number: v.number,
      type: v.type,
      date: isoDate(v.date),
      narration: v.narration,
      reference: v.reference,
      source: v.source === 'AUTO' ? 'AUTO' : 'MANUAL',
      sourceType: v.sourceType,
      sourceId: v.sourceId,
      reversalOf: v.reversalOf,
      reversedBy: v.reversedBy,
      lines: v.lines.map((l) => ({
        ledgerId: l.ledgerId,
        ledgerName: l.ledger.name,
        group: l.ledger.group,
        debitPaise: n(l.debitPaise),
        creditPaise: n(l.creditPaise),
      })),
      totalPaise: n(v.totalPaise),
      createdByName: v.createdByName,
      createdAt: v.createdAt.toISOString(),
    };
  }

  private async record(
    tx: Db,
    user: CurrentUserContext,
    action: string,
    entityType: string,
    entityId: string,
    data: object,
  ) {
    await this.audit.record(
      {
        tenantId: user.tenantId,
        actorUserId: user.userId,
        action,
        entityType,
        entityId,
        data: toJson(data),
      },
      tx,
    );
  }
}
