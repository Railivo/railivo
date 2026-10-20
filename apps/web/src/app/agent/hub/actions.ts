'use server';

import { hubLoadSchema, hubReceiveSchema, type LoadDto } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';
import { count } from '@/lib/text';

/** The loading agent confirms what reached the hub. */
export async function agentReceiveAtHubAction(
  dispatchId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const ids = form.getAll('biltyId').map(String);
  if (!ids.length) return { error: 'Tick the bilties you have received.' };
  const parsed = hubReceiveSchema.safeParse({ biltyIds: ids, note: text(form, 'note') });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend(`/agent/hub/dispatches/${dispatchId}/receive`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/agent/hub');
  return { success: `Thank you. ${count(ids.length, 'bilty', 'bilties')} marked received.` };
}

/** The loading agent puts bilties waiting at the hub on a train. */
export async function agentHubLoadAction(
  hubId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = hubLoadSchema.safeParse({
    hubId,
    originStationId: text(form, 'originStationId'),
    trainNumber: text(form, 'trainNumber'),
    bookingType: text(form, 'bookingType') || 'LEASE',
    pwbNumber: text(form, 'pwbNumber'),
    notes: text(form, 'notes'),
    biltyIds: form.getAll('biltyId').map(String),
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  let load: LoadDto;
  try {
    load = await adminSend<LoadDto>('/agent/hub/loads', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect(`/agent/loads/${load.id}`);
}
