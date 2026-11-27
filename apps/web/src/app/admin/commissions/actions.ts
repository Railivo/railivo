'use server';

import { commissionPaymentCancelSchema, commissionPaymentSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

/** Pays the ticked commissions to one agent or staff member (decision 0065). */
export async function payCommissionsAction(
  payee: { payee: 'AGENT' | 'STAFF'; payeeId: string },
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = commissionPaymentSchema.safeParse({
    ...payee,
    commissionIds: form.getAll('biltyId').map(String),
    paidOn: text(form, 'paidOn'),
    mode: text(form, 'mode'),
    reference: text(form, 'reference'),
    note: text(form, 'note'),
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  try {
    await adminSend('/commission-payouts', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/commissions');
  return { success: 'Payment recorded.' };
}

export async function cancelCommissionPaymentAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = commissionPaymentCancelSchema.safeParse({ reason: text(form, 'reason') });
  if (!parsed.success) return { error: 'Give a reason for cancelling.' };
  try {
    await adminSend(`/commission-payouts/${id}/cancel`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/commissions');
  return { success: 'Payment cancelled.' };
}
