import { z } from 'zod';
import { PAYMENT_MODES, type PaymentMode } from './delivery';

/**
 * Wallets (decision 0067). An agent or a customer company keeps money with the office: they top
 * it up, and it pays for their bilties (or, for agents, stands against the To Pay cash they hold).
 * A wallet may go below zero down to the credit the office allows it. Every change is an entry,
 * never edited; a mistaken top-up is cancelled, which leaves it on record.
 */

export const WALLET_HOLDERS = ['PARTY', 'AGENT'] as const;
export type WalletHolder = (typeof WALLET_HOLDERS)[number];
export const WALLET_HOLDER_LABELS: Record<WalletHolder, string> = {
  PARTY: 'Customer',
  AGENT: 'Agent',
};

export const WALLET_ENTRY_KINDS = ['TOPUP', 'SPEND', 'REFUND'] as const;
export type WalletEntryKind = (typeof WALLET_ENTRY_KINDS)[number];
export const WALLET_ENTRY_KIND_LABELS: Record<WalletEntryKind, string> = {
  TOPUP: 'Added',
  SPEND: 'Paid for a bilty',
  REFUND: 'Given back',
};

const blank = (v: unknown) => (typeof v === 'string' && !v.trim() ? undefined : v);
const amount = z.number().int().min(1, 'Enter the amount').max(100_000_000_00);

export const walletHolderSchema = z.object({
  holder: z.enum(WALLET_HOLDERS),
  holderId: z.uuid(),
});

/** Money added to a wallet (or, as REFUND, paid back out of it). */
export const walletTopUpSchema = walletHolderSchema.extend({
  kind: z.enum(['TOPUP', 'REFUND']).default('TOPUP'),
  amountPaise: amount,
  entryDate: z.iso.date('Enter the date'),
  mode: z.enum(PAYMENT_MODES, 'Choose how the money came or went'),
  reference: z.preprocess(blank, z.string().trim().max(80).optional()),
  note: z.preprocess(blank, z.string().trim().max(300).optional()),
});
export type WalletTopUpInput = z.infer<typeof walletTopUpSchema>;

/** How far below zero the wallet may go; empty means not at all. */
export const walletCreditSchema = walletHolderSchema.extend({
  creditLimitPaise: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z.number().int().min(0).max(100_000_000_00).nullable(),
  ),
});
export type WalletCreditInput = z.infer<typeof walletCreditSchema>;

export const walletEntryCancelSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason').max(300),
});

export interface WalletEntryDto {
  id: string;
  kind: WalletEntryKind;
  /** Signed: plus adds to the wallet, minus takes from it. */
  amountPaise: number;
  entryDate: string;
  mode: PaymentMode | null;
  reference: string | null;
  note: string | null;
  bilty: { id: string; number: string } | null;
  createdByName: string | null;
  createdAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
}

export interface WalletSummaryDto {
  holder: WalletHolder;
  holderId: string;
  name: string;
  balancePaise: number;
  creditLimitPaise: number | null;
  /** What can still be spent: balance plus the credit allowed. */
  availablePaise: number;
}

export interface WalletDto extends WalletSummaryDto {
  entries: WalletEntryDto[];
  /**
   * For agents (decision 0069): To Pay cash they hold (collected, not yet sent), and how much more
   * they may collect before sending money in. Room is null when no limit is set.
   */
  agent?: { heldPaise: number; roomPaise: number | null };
}

/**
 * How much more To Pay cash an agent may collect: their wallet balance plus their credit limit,
 * less what they already hold. Null means no limit is set.
 */
export function agentRoom(
  balancePaise: number,
  creditLimitPaise: number | null,
  heldPaise: number,
): number | null {
  if (creditLimitPaise === null) return null;
  return balancePaise + creditLimitPaise - heldPaise;
}

/** What can still be spent from a wallet. */
export function walletAvailable(balancePaise: number, creditLimitPaise: number | null): number {
  return balancePaise + (creditLimitPaise ?? 0);
}

/** Whether a wallet can pay this much, keeping within the credit allowed. */
export function walletCanPay(
  balancePaise: number,
  creditLimitPaise: number | null,
  amountPaise: number,
): boolean {
  return amountPaise <= walletAvailable(balancePaise, creditLimitPaise);
}

/* ---------- Paying bilties from a wallet (decision 0068) ---------- */

/** Pays what is due on a bilty from its billed customer's wallet; less can be paid. */
export const walletPaymentSchema = z.object({
  amountPaise: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.number().int().min(1).max(100_000_000_00).optional(),
  ),
});
export type WalletPaymentInput = z.infer<typeof walletPaymentSchema>;

/** A bilty's billed customer's wallet, as the bilty page and portal show it. */
export interface BiltyWalletDto {
  partyId: string;
  name: string;
  /** Still to be paid on the bilty. */
  duePaise: number;
  /** What the wallet can still spend. */
  availablePaise: number;
  /** Payments for this bilty from the wallet, newest first. */
  payments: {
    id: string;
    amountPaise: number;
    createdAt: string;
    createdByName: string | null;
    cancelledAt: string | null;
  }[];
}
