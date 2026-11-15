'use server';

import { claimInputSchema } from '@railivo/shared';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

/** A claim for damage, shortage or loss on the customer's own shipment (decision 0051). */
export async function portalClaimAction(_prev: FormState, form: FormData): Promise<FormState> {
  const claimed = readRupees(text(form, 'claimed'));
  if (claimed.error) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: { claimedPaise: claimed.error },
    };
  }
  const parsed = claimInputSchema.safeParse({
    biltyId: text(form, 'biltyId'),
    kind: text(form, 'kind'),
    description: text(form, 'description'),
    claimedPaise: claimed.paise ?? '',
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  try {
    await adminSend('/portal/claims', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect('/portal/claims');
}
