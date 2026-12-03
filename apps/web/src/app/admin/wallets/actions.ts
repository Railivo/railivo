'use server';

import {
  type WalletHolder,
  walletCreditSchema,
  walletEntryCancelSchema,
  walletTopUpSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

const FIX = 'Please correct the highlighted fields.';
type Who = { holder: WalletHolder; holderId: string };
const page = (w: Who) => `/admin/wallets/${w.holder}/${w.holderId}`;

/** Money added to a wallet, or given back out of it (decision 0067). */
export async function walletMoneyAction(
  who: Who,
  kind: 'TOPUP' | 'REFUND',
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const amount = readRupees(text(form, 'amount'));
  if (amount.error || !amount.paise) {
    return { error: FIX, fieldErrors: { amountPaise: amount.error ?? 'Enter the amount' } };
  }
  const parsed = walletTopUpSchema.safeParse({
    ...who,
    kind,
    amountPaise: amount.paise,
    entryDate: text(form, 'entryDate'),
    mode: text(form, 'mode'),
    reference: text(form, 'reference'),
    note: text(form, 'note'),
  });
  if (!parsed.success) return { error: FIX, fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend('/wallets/entries', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(page(who));
  return { success: kind === 'TOPUP' ? 'Money added.' : 'Recorded as given back.' };
}

export async function walletCreditAction(
  who: Who,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const amount = readRupees(text(form, 'credit'));
  if (amount.error) return { error: FIX, fieldErrors: { creditLimitPaise: amount.error } };
  const parsed = walletCreditSchema.safeParse({ ...who, creditLimitPaise: amount.paise });
  if (!parsed.success) return { error: FIX, fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend('/wallets/credit', 'PUT', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(page(who));
  return { success: 'Credit saved.' };
}

export async function cancelWalletEntryAction(
  who: Who,
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = walletEntryCancelSchema.safeParse({ reason: text(form, 'reason') });
  if (!parsed.success) return { error: 'Give a reason for cancelling.' };
  try {
    await adminSend(`/wallets/entries/${id}/cancel`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(page(who));
  return { success: 'Cancelled.' };
}
