'use server';

import { walletEntryCancelSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState } from '@/lib/forms';

/** Pays what is due on the bilty from its customer's wallet (decision 0068). */
export async function payFromWalletAction(biltyId: string): Promise<{ error?: string }> {
  try {
    await adminSend(`/bilties/${biltyId}/wallet-payment`, 'POST', {});
  } catch (error) {
    return { error: errorState(error).error };
  }
  revalidatePath(`/admin/bilties/${biltyId}`);
  return {};
}

export async function undoWalletPaymentAction(
  biltyId: string,
  entryId: string,
  reason: string,
): Promise<{ error?: string }> {
  const parsed = walletEntryCancelSchema.safeParse({ reason });
  if (!parsed.success) return { error: 'Give a reason.' };
  try {
    await adminSend(`/bilties/wallet-payments/${entryId}/undo`, 'POST', parsed.data);
  } catch (error) {
    return { error: errorState(error).error };
  }
  revalidatePath(`/admin/bilties/${biltyId}`);
  return {};
}
