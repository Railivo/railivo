import { z } from 'zod';

/**
 * The accounts book (docs/PLAN.md 5.11, 3I-3): double-entry ledgers and vouchers. Amounts are
 * paise. A balance is debit minus credit: positive is Dr, negative is Cr.
 */

export const LEDGER_GROUPS = [
  'CASH',
  'BANK',
  'CUSTOMER',
  'SUPPLIER',
  'DIRECT_INCOME',
  'INDIRECT_INCOME',
  'DIRECT_EXPENSE',
  'INDIRECT_EXPENSE',
  'DUTIES_TAXES',
  'CURRENT_ASSET',
  'CURRENT_LIABILITY',
  'CAPITAL',
  'SUSPENSE',
] as const;
export type LedgerGroup = (typeof LEDGER_GROUPS)[number];
export const LEDGER_GROUP_LABELS: Record<LedgerGroup, string> = {
  CASH: 'Cash in hand',
  BANK: 'Bank accounts',
  CUSTOMER: 'Customers (sundry debtors)',
  SUPPLIER: 'Suppliers (sundry creditors)',
  DIRECT_INCOME: 'Direct income',
  INDIRECT_INCOME: 'Indirect income',
  DIRECT_EXPENSE: 'Direct expenses',
  INDIRECT_EXPENSE: 'Indirect expenses',
  DUTIES_TAXES: 'Duties and taxes (GST, TDS payable)',
  CURRENT_ASSET: 'Current assets (TDS receivable, advances)',
  CURRENT_LIABILITY: 'Current liabilities',
  CAPITAL: 'Capital',
  SUSPENSE: 'Suspense',
};
/** Groups where money is held; receipts go in and payments come out of these. */
export const MONEY_GROUPS: readonly LedgerGroup[] = ['CASH', 'BANK'];
export const EXPENSE_GROUPS: readonly LedgerGroup[] = ['DIRECT_EXPENSE', 'INDIRECT_EXPENSE'];
export const INCOME_GROUPS: readonly LedgerGroup[] = ['DIRECT_INCOME', 'INDIRECT_INCOME'];
/** Groups a person can add ledgers to by hand; customers and suppliers come from their records. */
export const MANUAL_LEDGER_GROUPS: readonly LedgerGroup[] = LEDGER_GROUPS.filter(
  (g) => g !== 'CUSTOMER' && g !== 'SUPPLIER',
);

export const VOUCHER_TYPES = [
  'RECEIPT',
  'PAYMENT',
  'EXPENSE',
  'INCOME',
  'CONTRA',
  'JOURNAL',
  'SALES',
  'CREDIT_NOTE',
  'DEBIT_NOTE',
] as const;
export type VoucherType = (typeof VOUCHER_TYPES)[number];
/** Vouchers people make by hand; the others are made by operations (3I-3b). */
export const MANUAL_VOUCHER_TYPES = [
  'RECEIPT',
  'PAYMENT',
  'EXPENSE',
  'INCOME',
  'CONTRA',
  'JOURNAL',
] as const satisfies readonly VoucherType[];
export type ManualVoucherType = (typeof MANUAL_VOUCHER_TYPES)[number];
export const VOUCHER_TYPE_LABELS: Record<VoucherType, string> = {
  RECEIPT: 'Receipt',
  PAYMENT: 'Payment',
  EXPENSE: 'Expense',
  INCOME: 'Income',
  CONTRA: 'Contra (cash ↔ bank)',
  JOURNAL: 'Journal',
  SALES: 'Sales',
  CREDIT_NOTE: 'Credit note',
  DEBIT_NOTE: 'Debit note',
};
/** Number codes: NL/RCV/26-27/0001. */
export const VOUCHER_TYPE_CODES: Record<VoucherType, string> = {
  RECEIPT: 'RCV',
  PAYMENT: 'PAY',
  EXPENSE: 'EXP',
  INCOME: 'INC',
  CONTRA: 'CON',
  JOURNAL: 'JRN',
  SALES: 'SAL',
  CREDIT_NOTE: 'CRN',
  DEBIT_NOTE: 'DBN',
};

function blank(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
}
const optionalText = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());
const paise = z.number().int().min(0).max(1_000_000_000_00);

export const ledgerInputSchema = z.object({
  name: z.string().trim().min(2, 'Give the ledger a name').max(80),
  group: z.enum(LEDGER_GROUPS),
  /** Signed: positive is a debit balance, negative a credit balance. */
  openingBalancePaise: z.number().int().min(-1_000_000_000_00).max(1_000_000_000_00).default(0),
  openingDate: z.preprocess(blank, z.iso.date().optional()),
  bankName: optionalText(80),
  bankAccountNumber: optionalText(40),
  bankIfsc: optionalText(20),
  /** The ledger's name in Tally, if different (3I-3c). */
  tallyName: optionalText(80),
  isActive: z.boolean().default(true),
});
export type LedgerInput = z.infer<typeof ledgerInputSchema>;

export const voucherLineSchema = z
  .object({
    /**
     * A ledger id, or a customer, agent or leaseholder ("party:<id>") whose ledger is made the
     * first time it is used.
     */
    ledgerId: z.string().regex(/^((party|agent|leaseholder):)?[0-9a-f-]{36}$/i, 'Choose a ledger'),
    debitPaise: paise.default(0),
    creditPaise: paise.default(0),
  })
  .refine((l) => l.debitPaise > 0 !== l.creditPaise > 0, {
    message: 'Each line is either a debit or a credit',
  });
export type VoucherLineInput = z.infer<typeof voucherLineSchema>;

export const voucherInputSchema = z
  .object({
    type: z.enum(MANUAL_VOUCHER_TYPES),
    date: z.iso.date('Enter the date'),
    narration: z.string().trim().min(3, 'Write what this is for').max(300),
    reference: optionalText(80),
    branchId: z.preprocess(blank, z.uuid().optional()),
    lines: z.array(voucherLineSchema).min(2, 'A voucher needs at least two lines').max(40),
  })
  .refine((v) => voucherTotals(v.lines).balanced, {
    message: 'Debits and credits must be equal',
    path: ['lines'],
  });
export type VoucherInput = z.infer<typeof voucherInputSchema>;

export const voucherReverseSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason').max(300),
  date: z.preprocess(blank, z.iso.date().optional()),
});

export function voucherTotals(lines: { debitPaise: number; creditPaise: number }[]) {
  const debit = lines.reduce((s, l) => s + l.debitPaise, 0);
  const credit = lines.reduce((s, l) => s + l.creditPaise, 0);
  return { debit, credit, balanced: debit === credit && debit > 0 };
}

/**
 * The rules each voucher type follows, given the groups of the ledgers on each side.
 * Returns a problem to show, or null.
 */
export function voucherProblem(
  type: ManualVoucherType,
  lines: { group: LedgerGroup; debitPaise: number; creditPaise: number }[],
): string | null {
  const debits = lines.filter((l) => l.debitPaise > 0).map((l) => l.group);
  const credits = lines.filter((l) => l.creditPaise > 0).map((l) => l.group);
  const isMoney = (g: LedgerGroup) => MONEY_GROUPS.includes(g);
  switch (type) {
    case 'RECEIPT':
      if (!debits.every(isMoney)) return 'A receipt puts money into cash or a bank account';
      if (credits.some(isMoney)) return 'Moving money between cash and bank is a contra';
      return null;
    case 'PAYMENT':
      if (!credits.every(isMoney)) return 'A payment takes money out of cash or a bank account';
      if (debits.some(isMoney)) return 'Moving money between cash and bank is a contra';
      return null;
    case 'EXPENSE':
      if (!credits.every(isMoney)) return 'An expense is paid from cash or a bank account';
      if (!debits.every((g) => EXPENSE_GROUPS.includes(g))) return 'Choose an expense head';
      return null;
    case 'INCOME':
      if (!debits.every(isMoney)) return 'Income is received into cash or a bank account';
      if (!credits.every((g) => INCOME_GROUPS.includes(g))) return 'Choose an income head';
      return null;
    case 'CONTRA':
      if (![...debits, ...credits].every(isMoney)) {
        return 'A contra only moves money between cash and bank accounts';
      }
      return null;
    case 'JOURNAL':
      return null;
  }
}

/** "₹1,250.00 Dr" style side for a signed balance. */
export function balanceSide(balancePaise: number): 'Dr' | 'Cr' | '' {
  if (balancePaise > 0) return 'Dr';
  if (balancePaise < 0) return 'Cr';
  return '';
}

/** A ledger to choose on a voucher, including customers, agents and leaseholders without one yet. */
export interface LedgerOption {
  /** A ledger id, or "party:<id>", "agent:<id>", "leaseholder:<id>". */
  id: string;
  name: string;
  group: LedgerGroup;
}

export interface LedgerDto {
  id: string;
  name: string;
  group: LedgerGroup;
  /** Made by Railivo (cash, GST, freight income…) or for a customer, agent or leaseholder. */
  systemKey: string | null;
  partyId: string | null;
  agentId: string | null;
  leaseholderId: string | null;
  openingBalancePaise: number;
  openingDate: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  tallyName: string | null;
  isActive: boolean;
  /** Balance today, opening included. */
  balancePaise: number;
}

export interface VoucherLineDto {
  ledgerId: string;
  ledgerName: string;
  group: LedgerGroup;
  debitPaise: number;
  creditPaise: number;
}

export interface VoucherDto {
  id: string;
  number: string;
  type: VoucherType;
  date: string;
  narration: string;
  reference: string | null;
  /** Made by hand, or by an operation (bilty, payment received…) in 3I-3b. */
  source: 'MANUAL' | 'AUTO';
  sourceType: string | null;
  sourceId: string | null;
  reversalOf: { id: string; number: string } | null;
  reversedBy: { id: string; number: string } | null;
  lines: VoucherLineDto[];
  totalPaise: number;
  createdByName: string | null;
  createdAt: string;
}

export interface LedgerStatementDto {
  ledger: LedgerDto;
  from: string;
  to: string;
  openingPaise: number;
  rows: {
    voucherId: string;
    number: string;
    type: VoucherType;
    date: string;
    narration: string;
    /** The other ledgers on the voucher. */
    against: string;
    debitPaise: number;
    creditPaise: number;
    balancePaise: number;
  }[];
  debitPaise: number;
  creditPaise: number;
  closingPaise: number;
}

export interface TrialBalanceDto {
  asOn: string;
  rows: { ledgerId: string; name: string; group: LedgerGroup; balancePaise: number }[];
  debitPaise: number;
  creditPaise: number;
  /** Opening balances that don't match each other show here, like Tally. */
  openingDifferencePaise: number;
}

/* ----- Bank reconciliation, reports and Tally (3I-3c) ----- */

export const lineClearSchema = z.object({
  /** The date the bank statement shows the entry; empty marks it not yet in the bank. */
  clearedOn: z.preprocess(blank, z.iso.date().nullable().default(null)),
});

export interface ReconciliationDto {
  ledger: { id: string; name: string };
  asOn: string;
  /** What the books say the account holds. */
  bookBalancePaise: number;
  /** What the bank should show: opening plus entries it has cleared by the date. */
  bankBalancePaise: number;
  /** Entries the bank has not shown yet, oldest first. */
  uncleared: {
    lineId: string;
    voucherId: string;
    number: string;
    date: string;
    narration: string;
    reference: string | null;
    debitPaise: number;
    creditPaise: number;
  }[];
  /** Entries cleared recently, so a wrong date can be put right. */
  cleared: {
    lineId: string;
    voucherId: string;
    number: string;
    date: string;
    clearedOn: string;
    narration: string;
    debitPaise: number;
    creditPaise: number;
  }[];
}

export interface ExpenseHeadsDto {
  from: string;
  to: string;
  rows: { ledgerId: string; name: string; group: LedgerGroup; amountPaise: number }[];
  totalPaise: number;
}

export interface TdsRegisterDto {
  from: string;
  to: string;
  rows: {
    collectionId: string;
    receivedOn: string;
    receiptNumber: string | null;
    biltyId: string;
    biltyNumber: string;
    customer: string;
    gstin: string | null;
    /** Money received with this TDS. */
    amountPaise: number;
    tdsPaise: number;
  }[];
  tdsPaise: number;
}

/** Tally's own group names for each ledger group (decision 0019). */
export const TALLY_GROUPS: Record<LedgerGroup, string> = {
  CASH: 'Cash-in-Hand',
  BANK: 'Bank Accounts',
  CUSTOMER: 'Sundry Debtors',
  SUPPLIER: 'Sundry Creditors',
  DIRECT_INCOME: 'Direct Incomes',
  INDIRECT_INCOME: 'Indirect Incomes',
  DIRECT_EXPENSE: 'Direct Expenses',
  INDIRECT_EXPENSE: 'Indirect Expenses',
  DUTIES_TAXES: 'Duties & Taxes',
  CURRENT_ASSET: 'Current Assets',
  CURRENT_LIABILITY: 'Current Liabilities',
  CAPITAL: 'Capital Account',
  SUSPENSE: 'Suspense A/c',
};

/** Tally's voucher types for each Railivo voucher type. */
export const TALLY_VOUCHER_TYPES: Record<VoucherType, string> = {
  RECEIPT: 'Receipt',
  PAYMENT: 'Payment',
  EXPENSE: 'Payment',
  INCOME: 'Receipt',
  CONTRA: 'Contra',
  JOURNAL: 'Journal',
  SALES: 'Sales',
  CREDIT_NOTE: 'Credit Note',
  DEBIT_NOTE: 'Debit Note',
};
