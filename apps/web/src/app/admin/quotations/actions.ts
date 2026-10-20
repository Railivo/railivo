'use server';

import { type QuotationDto, quotationInputSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { errorState, type FormState, zodFieldErrors } from '@/lib/forms';

/** The form sends the whole quotation as JSON (lines are built in the browser). */
export async function saveQuotationAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get('payload') ?? '{}'));
  } catch {
    return { error: 'The form could not be read. Reload the page and try again.' };
  }
  const parsed = quotationInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  let saved: QuotationDto;
  try {
    saved = id
      ? await adminSend<QuotationDto>(`/quotations/${id}`, 'PUT', parsed.data)
      : await adminSend<QuotationDto>('/quotations', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect(`/admin/quotations/${saved.id}`);
}

export async function quotationStatusAction(
  id: string,
  status: 'SENT' | 'ACCEPTED' | 'DECLINED',
): Promise<FormState> {
  try {
    await adminSend(`/quotations/${id}/status`, 'POST', { status });
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/quotations/${id}`);
  return {};
}
