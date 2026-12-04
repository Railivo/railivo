'use server';

import {
  chargeMonthSchema,
  tenantCreditSchema,
  tenantWalletEntrySchema,
  walletEntryCancelSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

const FIX = 'Please correct the highlighted fields.';

/** Money a company paid in, money given back, or a correction (decision 0073). */
export async function tenantEntryAction(
  tenantId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const kind = text(form, 'kind');
  const amount = readRupees(text(form, 'amount').replace(/^-/, ''));
  if (amount.error || !amount.paise) {
    return { error: FIX, fieldErrors: { amountPaise: amount.error ?? 'Enter the amount' } };
  }
  // Adjustments are a charge (minus) unless marked as a credit.
  const signed =
    kind === 'ADJUSTMENT' && text(form, 'direction') !== 'credit' ? -amount.paise : amount.paise;
  const parsed = tenantWalletEntrySchema.safeParse({
    kind,
    amountPaise: signed,
    entryDate: text(form, 'entryDate'),
    mode: kind === 'ADJUSTMENT' ? '' : text(form, 'mode'),
    reference: text(form, 'reference'),
    note: text(form, 'note'),
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? FIX,
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  try {
    await adminSend(`/platform/tenants/${tenantId}/wallet/entries`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/platform/${tenantId}`);
  return { success: 'Saved.' };
}

export async function tenantCreditAction(
  tenantId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const amount = readRupees(text(form, 'credit'));
  if (amount.error) return { error: FIX, fieldErrors: { creditLimitPaise: amount.error } };
  const parsed = tenantCreditSchema.safeParse({ creditLimitPaise: amount.paise });
  if (!parsed.success) return { error: FIX };
  try {
    await adminSend(`/platform/tenants/${tenantId}/wallet/credit`, 'PUT', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/platform/${tenantId}`);
  return { success: 'Credit saved.' };
}

export async function cancelTenantEntryAction(
  tenantId: string,
  entryId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = walletEntryCancelSchema.safeParse({ reason: text(form, 'reason') });
  if (!parsed.success) return { error: 'Give a reason.' };
  try {
    await adminSend(`/platform/wallet-entries/${entryId}/cancel`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/platform/${tenantId}`);
  return { success: 'Cancelled.' };
}

/** Charges a month now; safe to repeat (decision 0073). */
export async function chargeMonthAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = chargeMonthSchema.safeParse({ month: text(form, 'month') });
  if (!parsed.success) return { error: 'Choose a month.' };
  try {
    const res = await adminSend<{ month: string; charged: number }>(
      '/platform/charge',
      'POST',
      parsed.data,
    );
    revalidatePath('/admin/platform');
    return {
      success: res?.charged
        ? `Charged ${res.charged} ${res.charged === 1 ? 'company' : 'companies'} for ${res.month}.`
        : `Nothing more to charge for ${parsed.data.month}.`,
    };
  } catch (error) {
    return errorState(error);
  }
}

/** Cancels a month's tax invoice, to waive or redo it (decision 0077). */
export async function cancelInvoiceAction(
  tenantId: string,
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = walletEntryCancelSchema.safeParse({ reason: text(form, 'reason') });
  if (!parsed.success) return { error: 'Give a reason.' };
  try {
    await adminSend(`/platform/invoices/${id}/cancel`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/platform/${tenantId}`);
  return { success: 'Invoice cancelled.' };
}
