'use server';

import { receiveSchema, statusNoteSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState, type FormState, text, ticks, zodFieldErrors } from '@/lib/forms';

const MESSAGES = {
  loaded: 'Thank you. The office has been told the parcels are loaded.',
  arrived: 'Marked arrived.',
  receive: 'Marked received.',
};

/** What an agent reports about a load at their station. */
export async function agentLoadAction(
  id: string,
  step: 'loaded' | 'arrived' | 'receive',
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const ids = form.getAll('biltyId').map(String);
  const parsed =
    step === 'receive'
      ? receiveSchema.safeParse({ biltyIds: ids, note: text(form, 'note'), confirmed: ticks(form) })
      : statusNoteSchema.safeParse({ note: text(form, 'note'), confirmed: ticks(form) });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  if (step === 'receive' && ids.length === 0)
    return { error: 'Tick the bilties you have received.' };
  try {
    await adminSend(`/agent/loads/${id}/${step}`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/agent/loads/${id}`);
  revalidatePath('/agent');
  return { success: MESSAGES[step] };
}
