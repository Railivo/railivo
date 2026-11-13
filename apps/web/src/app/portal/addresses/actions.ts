'use server';

import { partyAddressInputSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

export async function addAddressAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = partyAddressInputSchema.safeParse({
    label: text(form, 'label'),
    address: text(form, 'address'),
    pincode: text(form, 'pincode'),
    contactName: text(form, 'contactName'),
    contactMobile: text(form, 'contactMobile'),
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  try {
    await adminSend('/portal/addresses', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/portal/addresses');
  return { success: 'Saved. Choose it under “Saved place” when you book a pickup.' };
}

export async function removeAddressAction(id: string): Promise<FormState> {
  try {
    await adminSend(`/portal/addresses/${id}`, 'DELETE');
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/portal/addresses');
  return {};
}
