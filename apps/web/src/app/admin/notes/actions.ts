'use server';

import { type BiltyNoteDto, noteCancelSchema, noteInputSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

function invalid(error: Parameters<typeof zodFieldErrors>[0]): FormState {
  return { error: 'Please correct the highlighted fields.', fieldErrors: zodFieldErrors(error) };
}

export async function createNoteAction(_prev: FormState, form: FormData): Promise<FormState> {
  const amount = readRupees(text(form, 'amount'));
  if (amount.error) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: { taxablePaise: amount.error },
    };
  }
  const parsed = noteInputSchema.safeParse({
    biltyId: text(form, 'biltyId'),
    kind: text(form, 'kind'),
    noteDate: text(form, 'noteDate'),
    taxablePaise: amount.paise ?? 0,
    reason: text(form, 'reason'),
  });
  if (!parsed.success) return invalid(parsed.error);
  let saved: BiltyNoteDto;
  try {
    saved = await adminSend<BiltyNoteDto>('/notes', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect(`/admin/notes/${saved.id}`);
}

export async function cancelNoteAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = noteCancelSchema.safeParse({ reason: text(form, 'reason') });
  if (!parsed.success) return invalid(parsed.error);
  try {
    await adminSend(`/notes/${id}/cancel`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/notes/${id}`);
  return { success: 'Note cancelled. What it did to the bilty has been undone.' };
}
