'use server';

import {
  type OnlineOrderDto,
  onlinePaymentConfirmSchema,
  onlineTopUpSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { errorState } from '@/lib/forms';

/** Makes the Razorpay order for money added online (decision 0078). */
export async function startOnlineTopUpAction(
  rupees: string,
): Promise<{ order?: OnlineOrderDto; error?: string }> {
  const amount = readRupees(rupees);
  if (amount.error || !amount.paise) return { error: amount.error ?? 'Enter the amount' };
  const parsed = onlineTopUpSchema.safeParse({ amountPaise: amount.paise });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Check the amount' };
  try {
    return {
      order: await adminSend<OnlineOrderDto>('/billing/online/orders', 'POST', parsed.data),
    };
  } catch (error) {
    return { error: errorState(error).error };
  }
}

/** Razorpay's answer; the API checks its signature before crediting. */
export async function confirmOnlineTopUpAction(input: {
  orderId: string;
  paymentId: string;
  signature: string;
}): Promise<{ error?: string }> {
  const parsed = onlinePaymentConfirmSchema.safeParse(input);
  if (!parsed.success) return { error: 'The payment answer was not complete.' };
  try {
    await adminSend('/billing/online/confirm', 'POST', parsed.data);
  } catch (error) {
    return { error: errorState(error).error };
  }
  revalidatePath('/admin/settings/billing');
  return {};
}
