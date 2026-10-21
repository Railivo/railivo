'use server';

import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState, type FormState } from '@/lib/forms';

/** Marks one of the company's sub-steps done on a bilty. */
export async function markSubStepAction(biltyId: string, stepId: string): Promise<FormState> {
  try {
    await adminSend(`/bilties/${biltyId}/steps`, 'POST', { stepId });
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/bilties/${biltyId}`);
  return { success: 'Done.' };
}
