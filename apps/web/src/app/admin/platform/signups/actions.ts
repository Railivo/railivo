'use server';

import { type SignupApprovedDto, walletEntryCancelSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState } from '@/lib/forms';

/** Makes the company; returns its first sign-in, shown to the platform once (decision 0074). */
export async function approveSignupAction(
  id: string,
): Promise<SignupApprovedDto | { error: string }> {
  try {
    const done = await adminSend<SignupApprovedDto>(`/platform/signups/${id}/approve`, 'POST');
    revalidatePath('/admin/platform');
    return done;
  } catch (error) {
    return { error: errorState(error).error ?? 'Could not approve.' };
  }
}

export async function rejectSignupAction(id: string, reason: string): Promise<{ error?: string }> {
  const parsed = walletEntryCancelSchema.safeParse({ reason });
  if (!parsed.success) return { error: 'Give a reason.' };
  try {
    await adminSend(`/platform/signups/${id}/reject`, 'POST', parsed.data);
  } catch (error) {
    return { error: errorState(error).error };
  }
  revalidatePath('/admin/platform/signups');
  return {};
}
