'use server';

import { claimInputSchema } from '@railivo/shared';
import { redirect } from 'next/navigation';
import { adminSend, adminUpload } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { ApiError } from '@/lib/api';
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

/** Adds one photo to the customer's own open claim; it is saved as a Damage photo. */
export async function portalClaimPhotoAction(
  target: { kind: 'bilty' | 'load' | 'claim'; id: string },
  form: FormData,
): Promise<{ error?: string }> {
  if (target.kind !== 'claim' || !/^[0-9a-f-]{36}$/i.test(target.id)) return { error: 'Not found' };
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose a photo' };
  const body = new FormData();
  body.set('file', file, file.name || 'photo.jpg');
  body.set('category', 'DAMAGE');
  for (const key of ['caption', 'width', 'height']) {
    const value = form.get(key);
    if (typeof value === 'string' && value) body.set(key, value);
  }
  try {
    await adminUpload(`/portal/claims/${target.id}/photos`, body);
    return {};
  } catch (error) {
    if (error instanceof ApiError) return { error: error.message };
    throw error;
  }
}
