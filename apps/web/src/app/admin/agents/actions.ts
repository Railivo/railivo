'use server';

import { agentInputSchema } from '@railivo/shared';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import {
  checkbox,
  customFieldsFrom,
  errorState,
  type FormState,
  text,
  zodFieldErrors,
} from '@/lib/forms';

export async function saveAgentAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = agentInputSchema.safeParse({
    customFields: customFieldsFrom(form),
    name: text(form, 'name'),
    contactName: text(form, 'contactName'),
    phone: text(form, 'phone'),
    altPhone: text(form, 'altPhone'),
    email: text(form, 'email'),
    notes: text(form, 'notes'),
    isActive: checkbox(form, 'isActive'),
    stationIds: form.getAll('stationIds').filter((v): v is string => typeof v === 'string'),
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  try {
    if (id) await adminSend(`/agents/${id}`, 'PUT', parsed.data);
    else await adminSend('/agents', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect('/admin/agents');
}
