'use server';

import { type QuickLookupDto, quickLookupKey, quickLookupSchema } from '@railivo/shared';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { errorState, type FormState } from '@/lib/forms';

/**
 * Quick bilty: find the consignor's last booking and open a new bilty from it. The mobile or
 * GSTIN travels in the request body only; the page it opens carries just the bilty id.
 */
export async function quickLookupAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = quickLookupSchema.safeParse({ q: String(form.get('q') ?? '') });
  if (!parsed.success || !quickLookupKey(parsed.data.q)) {
    return { fieldErrors: { q: 'Type a 10-digit mobile number or a valid GSTIN' } };
  }
  let found: QuickLookupDto;
  try {
    found = await adminSend<QuickLookupDto>('/bilties/quick-lookup', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  if (!found.lastBilty) {
    return {
      error:
        'No earlier booking for this consignor. Start a full bilty instead; next time they come, it will be quick.',
    };
  }
  redirect(`/admin/bilties/new?from=${found.lastBilty.id}&quick=1`);
}
