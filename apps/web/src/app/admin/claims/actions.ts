'use server';

import {
  type ClaimDto,
  claimInputSchema,
  claimInvestigateSchema,
  claimRejectSchema,
  claimSettleSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

const FIX = 'Please correct the highlighted fields.';

export async function raiseClaimAction(_prev: FormState, form: FormData): Promise<FormState> {
  const claimed = readRupees(text(form, 'claimed'));
  if (claimed.error) return { error: FIX, fieldErrors: { claimedPaise: claimed.error } };
  const parsed = claimInputSchema.safeParse({
    biltyId: text(form, 'biltyId'),
    kind: text(form, 'kind'),
    description: text(form, 'description'),
    claimedPaise: claimed.paise ?? '',
  });
  if (!parsed.success) return { error: FIX, fieldErrors: zodFieldErrors(parsed.error) };
  let saved: ClaimDto;
  try {
    saved = await adminSend<ClaimDto>('/claims', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect(`/admin/claims/${saved.id}`);
}

export async function investigateClaimAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = claimInvestigateSchema.safeParse({ note: text(form, 'note') });
  if (!parsed.success) return { error: FIX, fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend(`/claims/${id}/investigate`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/claims/${id}`);
  return { success: 'Marked as being looked into.' };
}

export async function settleClaimAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const settled = readRupees(text(form, 'settled'));
  if (settled.error || settled.paise === null) {
    return { error: FIX, fieldErrors: { settledPaise: settled.error ?? 'Enter the amount' } };
  }
  const parsed = claimSettleSchema.safeParse({
    settledPaise: settled.paise,
    note: text(form, 'note'),
    creditNote: form.get('creditNote') === 'on',
  });
  if (!parsed.success) return { error: FIX, fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend(`/claims/${id}/settle`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/claims/${id}`);
  return { success: 'Settled.' };
}

export async function rejectClaimAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = claimRejectSchema.safeParse({ reason: text(form, 'reason') });
  if (!parsed.success) return { error: FIX, fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend(`/claims/${id}/reject`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/claims/${id}`);
  return { success: 'Rejected.' };
}
