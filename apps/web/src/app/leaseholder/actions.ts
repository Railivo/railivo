'use server';

import { workResponseSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState, type FormState, zodFieldErrors } from '@/lib/forms';

/** A leaseholder's answer to work given to them (decision 0042). */
export async function respondAction(id: string, accept: boolean, note: string): Promise<FormState> {
  const parsed = workResponseSchema.safeParse({ accept, note });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend(`/leaseholder-area/work/${id}/respond`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/leaseholder');
  return {};
}
