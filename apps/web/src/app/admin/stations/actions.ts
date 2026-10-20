'use server';

import { stationInputSchema } from '@railivo/shared';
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

export async function saveStationAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = stationInputSchema.safeParse({
    customFields: customFieldsFrom(form),
    code: text(form, 'code'),
    name: text(form, 'name'),
    cityName: text(form, 'cityName'),
    state: text(form, 'state'),
    isActive: checkbox(form, 'isActive'),
    podRequired: checkbox(form, 'podRequired'),
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  try {
    if (id) await adminSend(`/stations/${id}`, 'PUT', parsed.data);
    else await adminSend('/stations', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect('/admin/stations');
}
