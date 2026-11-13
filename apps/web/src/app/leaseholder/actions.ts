'use server';

import { workResponseSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState, type FormState, zodFieldErrors } from '@/lib/forms';

/** A leaseholder's or agent's answer to work given to them (decisions 0042, 0044). */
export async function respondAction(
  area: 'leaseholder' | 'agent',
  id: string,
  accept: boolean,
  note: string,
): Promise<FormState> {
  const parsed = workResponseSchema.safeParse({ accept, note });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend(
      area === 'leaseholder' ? `/leaseholder-area/work/${id}/respond` : `/agent/work/${id}/respond`,
      'POST',
      parsed.data,
    );
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(area === 'leaseholder' ? '/leaseholder' : '/agent/work');
  return {};
}
