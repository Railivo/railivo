'use server';

import { cancelReasonSchema, remittanceInputSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

export async function remittanceAction(
  agentId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const amount = readRupees(text(form, 'amount'));
  if (amount.error) return { fieldErrors: { amountPaise: amount.error } };
  const parsed = remittanceInputSchema.safeParse({
    agentId,
    collectionIds: form.getAll('collectionId').map(String),
    amountPaise: amount.paise ?? 0,
    mode: text(form, 'mode'),
    reference: text(form, 'reference'),
    receivedOn: text(form, 'receivedOn'),
    note: text(form, 'note'),
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  try {
    await adminSend('/remittances', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/agent-balances/${agentId}`);
  return { success: 'Remittance recorded.' };
}

export async function cancelRemittanceAction(
  agentId: string,
  remittanceId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = cancelReasonSchema.safeParse({ reason: text(form, 'reason') });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend(`/remittances/${remittanceId}/cancel`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/agent-balances/${agentId}`);
  return { success: 'Remittance cancelled.' };
}
