'use server';

import { partyInputSchema } from '@railivo/shared';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import {
  checkbox,
  customFieldsFrom,
  errorState,
  type FormState,
  text,
  zodFieldErrors,
} from '@/lib/forms';

export async function savePartyAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const limit = readRupees(text(form, 'creditLimit'));
  if (limit.error) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: { creditLimitPaise: limit.error },
    };
  }
  const parsed = partyInputSchema.safeParse({
    customFields: customFieldsFrom(form),
    name: text(form, 'name'),
    address: text(form, 'address'),
    city: text(form, 'city'),
    gstin: text(form, 'gstin'),
    mobile: text(form, 'mobile'),
    email: text(form, 'email'),
    isCreditCustomer: checkbox(form, 'isCreditCustomer'),
    creditCycle: text(form, 'creditCycle'),
    creditLimitPaise: limit.paise,
    notes: text(form, 'notes'),
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  try {
    if (id) await adminSend(`/parties/${id}`, 'PUT', parsed.data);
    else await adminSend('/parties', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect('/admin/parties');
}
