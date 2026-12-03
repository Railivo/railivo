'use server';

import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState } from '@/lib/forms';

/** The customer pays what is due on their bilty from their wallet (decision 0068). */
export async function portalPayFromWalletAction(biltyId: string): Promise<{ error?: string }> {
  try {
    await adminSend(`/portal/bilties/${biltyId}/wallet-payment`, 'POST', {});
  } catch (error) {
    return { error: errorState(error).error };
  }
  revalidatePath(`/portal/shipments/${biltyId}`);
  return {};
}
