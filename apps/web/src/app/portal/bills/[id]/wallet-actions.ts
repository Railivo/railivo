'use server';

import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState } from '@/lib/forms';

/** The customer pays everything due on their bill from their wallet (decision 0070). */
export async function portalPayBillFromWalletAction(id: string): Promise<{ error?: string }> {
  try {
    await adminSend(`/portal/bills/${id}/wallet-payment`, 'POST', {});
  } catch (error) {
    return { error: errorState(error).error };
  }
  revalidatePath(`/portal/bills/${id}`);
  return {};
}
