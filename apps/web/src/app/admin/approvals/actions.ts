'use server';

import { approvalDecisionSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState, type FormState, text } from '@/lib/forms';

/** Approve (the bilty is released) or reject with a reason (it stays held). */
export async function decideAction(
  id: string,
  biltyId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const approve = text(form, 'decision') === 'approve';
  const parsed = approvalDecisionSchema.safeParse({ approve, note: text(form, 'note') });
  if (!parsed.success) return { fieldErrors: { note: 'Say why it is rejected' } };
  try {
    await adminSend(`/approvals/${id}/decide`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/approvals');
  revalidatePath(`/admin/bilties/${biltyId}`);
  return {
    success: approve ? 'Approved. The bilty is released.' : 'Rejected. The bilty stays on hold.',
  };
}
