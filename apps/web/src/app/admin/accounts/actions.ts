'use server';

import {
  ledgerInputSchema,
  type VoucherDto,
  voucherInputSchema,
  voucherReverseSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

function invalid(error: Parameters<typeof zodFieldErrors>[0]): FormState {
  return { error: 'Please correct the highlighted fields.', fieldErrors: zodFieldErrors(error) };
}

/** Saves a voucher built by the form (sent as JSON so lines keep their order). */
export async function createVoucherAction(_prev: FormState, form: FormData): Promise<FormState> {
  let raw: unknown;
  try {
    raw = JSON.parse(text(form, 'payload') ?? '{}');
  } catch {
    return { error: 'Could not read the voucher. Please try again.' };
  }
  const parsed = voucherInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Please check the voucher' };
  }
  let saved: VoucherDto;
  try {
    saved = await adminSend<VoucherDto>('/accounts/vouchers', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect(`/admin/accounts/vouchers/${saved.id}?created=1`);
}

export async function reverseVoucherAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = voucherReverseSchema.safeParse({
    reason: text(form, 'reason'),
    date: text(form, 'date'),
  });
  if (!parsed.success) return invalid(parsed.error);
  let saved: VoucherDto;
  try {
    saved = await adminSend<VoucherDto>(`/accounts/vouchers/${id}/reverse`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect(`/admin/accounts/vouchers/${saved.id}`);
}

/** Adds a ledger, or changes one (name, opening balance, bank details, Tally name). */
export async function saveLedgerAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const opening = readRupees(text(form, 'opening') ?? '');
  if (opening.error) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: { openingBalancePaise: opening.error },
    };
  }
  const side = text(form, 'side') === 'CR' ? -1 : 1;
  const parsed = ledgerInputSchema.safeParse({
    name: text(form, 'name'),
    group: text(form, 'group'),
    openingBalancePaise: (opening.paise ?? 0) * side,
    openingDate: text(form, 'openingDate'),
    bankName: text(form, 'bankName'),
    bankAccountNumber: text(form, 'bankAccountNumber'),
    bankIfsc: text(form, 'bankIfsc'),
    tallyName: text(form, 'tallyName'),
    isActive: form.get('isActive') !== null || !form.has('activeShown'),
  });
  if (!parsed.success) return invalid(parsed.error);
  try {
    await adminSend(
      id ? `/accounts/ledgers/${id}` : '/accounts/ledgers',
      id ? 'PUT' : 'POST',
      parsed.data,
    );
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/accounts/ledgers');
  if (id) {
    revalidatePath(`/admin/accounts/ledgers/${id}`);
    return { success: 'Ledger saved.' };
  }
  redirect('/admin/accounts/ledgers');
}

/** Posts vouchers for operations recorded before the accounts book (safe to run again). */
export async function syncBooksAction(): Promise<{ error?: string; success?: string }> {
  try {
    const r = await adminSend<{ posted: number; reversed: number; unchanged: number }>(
      '/accounts/sync',
      'POST',
    );
    revalidatePath('/admin/accounts');
    return {
      success:
        r.posted || r.reversed
          ? `Done: ${r.posted} voucher${r.posted === 1 ? '' : 's'} posted, ${r.reversed} reversed.`
          : 'Everything was already in the books.',
    };
  } catch (error) {
    const state = errorState(error);
    return { error: state.error ?? 'Could not bring in the records' };
  }
}

/** Marks the date the bank statement shows an entry, or empties it. */
export async function clearLineAction(
  lineId: string,
  clearedOn: string | null,
  ledgerId: string,
): Promise<{ error?: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(lineId)) return { error: 'Not found' };
  try {
    await adminSend(`/accounts/lines/${lineId}/clear`, 'POST', { clearedOn });
  } catch (error) {
    const state = errorState(error);
    return { error: state.error ?? 'Could not save' };
  }
  revalidatePath(`/admin/accounts/ledgers/${ledgerId}/reconcile`);
  return {};
}
