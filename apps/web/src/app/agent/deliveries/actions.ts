'use server';

import { deliveryStepSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { readDeliverForm } from '@/lib/delivery-form';
import { errorState, type FormState, text, ticks } from '@/lib/forms';

/** Agents always record collections as their own, with their service charge. */
export async function agentDeliverAction(
  biltyId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const read = readDeliverForm(form, 'AGENT');
  if (read.state) return read.state;
  try {
    await adminSend(`/agent/bilties/${biltyId}/deliver`, 'POST', read.input);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/agent/deliveries');
  revalidatePath('/agent/balance');
  return { success: 'Delivered. Thank you.' };
}

/** Sends the consignee a new delivery code. */
export async function agentResendCodeAction(biltyId: string): Promise<FormState> {
  try {
    await adminSend(`/agent/bilties/${biltyId}/delivery-code`, 'POST');
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/agent/deliveries');
  return { success: 'A new code is on its way to the consignee.' };
}

export async function agentStepAction(
  biltyId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = deliveryStepSchema.safeParse({
    step: text(form, 'step'),
    note: text(form, 'note'),
    confirmed: ticks(form),
  });
  if (!parsed.success) return { error: 'Choose what happened.' };
  try {
    await adminSend(`/agent/bilties/${biltyId}/delivery-step`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/agent/deliveries');
  return { success: 'Updated.' };
}
