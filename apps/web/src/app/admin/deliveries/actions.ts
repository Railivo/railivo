'use server';

import { cancelReasonSchema, deliveryStepSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { readCollection, readDeliverForm } from '@/lib/delivery-form';
import { errorState, type FormState, text, ticks, zodFieldErrors } from '@/lib/forms';

function refresh(biltyId: string) {
  revalidatePath(`/admin/bilties/${biltyId}`);
  revalidatePath('/admin/deliveries');
}

export async function deliverAction(
  biltyId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const read = readDeliverForm(form, null);
  if (read.state) return read.state;
  try {
    await adminSend(`/bilties/${biltyId}/deliver`, 'POST', read.input);
  } catch (error) {
    return errorState(error);
  }
  refresh(biltyId);
  return { success: 'Delivered.' };
}

/** Sends the consignee a new delivery code. */
export async function resendCodeAction(biltyId: string): Promise<FormState> {
  try {
    await adminSend(`/bilties/${biltyId}/delivery-code`, 'POST');
  } catch (error) {
    return errorState(error);
  }
  refresh(biltyId);
  return { success: 'A new code is on its way to the consignee.' };
}

export async function deliveryStepAction(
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
    await adminSend(`/bilties/${biltyId}/delivery-step`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  refresh(biltyId);
  return { success: 'Updated.' };
}

export async function addCollectionAction(
  biltyId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const payment = readCollection(form, null);
  if (payment.errors)
    return { error: 'Please correct the highlighted fields.', fieldErrors: payment.errors };
  if (!payment.collection)
    return { fieldErrors: { 'collection.amountPaise': 'Enter the amount received' } };
  try {
    await adminSend(`/bilties/${biltyId}/collections`, 'POST', payment.collection);
  } catch (error) {
    return errorState(error);
  }
  refresh(biltyId);
  return { success: 'Payment recorded.' };
}

export async function cancelCollectionAction(
  biltyId: string,
  collectionId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = cancelReasonSchema.safeParse({ reason: text(form, 'reason') });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend(`/collections/${collectionId}/cancel`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  refresh(biltyId);
  return { success: 'Payment cancelled.' };
}
