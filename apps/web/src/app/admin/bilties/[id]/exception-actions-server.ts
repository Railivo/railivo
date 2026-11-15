'use server';

import { exceptionActionSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState } from '@/lib/forms';

/** Hold, resume, return, or mark damaged or lost (decision 0054). */
export async function exceptionAction(
  biltyId: string,
  action: string,
  note: string,
): Promise<{ error?: string }> {
  const parsed = exceptionActionSchema.safeParse({ action, note });
  if (!parsed.success) return { error: 'Say why, for the record.' };
  try {
    await adminSend(`/bilties/${encodeURIComponent(biltyId)}/exception`, 'POST', parsed.data);
  } catch (error) {
    return { error: errorState(error).error };
  }
  revalidatePath(`/admin/bilties/${biltyId}`);
  return {};
}
