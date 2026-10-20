'use server';

import { hubInputSchema } from '@railivo/shared';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { checkbox, errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

const ids = (form: FormData, name: string) =>
  form.getAll(name).filter((v): v is string => typeof v === 'string' && v !== '');

export async function saveHubAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = hubInputSchema.safeParse({
    name: text(form, 'name'),
    branchId: text(form, 'branchId'),
    stationIds: ids(form, 'stationIds'),
    agentIds: ids(form, 'agentIds'),
    notes: text(form, 'notes'),
    isActive: checkbox(form, 'isActive'),
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  try {
    if (id) await adminSend(`/hubs/${id}`, 'PUT', parsed.data);
    else await adminSend('/hubs', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect('/admin/hubs');
}
