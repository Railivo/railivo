'use server';

import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState } from '@/lib/forms';

/** Pays everything due on the bill from its customer's wallet (decision 0070). */
export async function payBillFromWalletAction(invoiceId: string): Promise<{ error?: string }> {
  try {
    await adminSend(`/invoices/${invoiceId}/wallet-payment`, 'POST', {});
  } catch (error) {
    return { error: errorState(error).error };
  }
  revalidatePath(`/admin/invoices/${invoiceId}`);
  return {};
}
