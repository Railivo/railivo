'use server';

import { exceptionActionSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { errorState } from '@/lib/forms';

/** Hold, resume, return, or mark damaged or lost (decision 0054). */
export async function exceptionAction(
  biltyId: string,
  action: string,
  note: string,
  /** Return charges in rupees, before GST, when marking it returned (decision 0066). */
  charges = '',
): Promise<{ error?: string }> {
  const amount = readRupees(charges);
  if (amount.error) return { error: amount.error };
  const parsed = exceptionActionSchema.safeParse({
    action,
    note,
    returnChargesPaise: amount.paise ?? undefined,
  });
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? 'Say why, for the record.' };
  try {
    await adminSend(`/bilties/${encodeURIComponent(biltyId)}/exception`, 'POST', parsed.data);
  } catch (error) {
    return { error: errorState(error).error };
  }
  revalidatePath(`/admin/bilties/${biltyId}`);
  return {};
}
