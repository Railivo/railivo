'use server';

import { type PortalUserCreatedDto, portalUserInputSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

export interface PortalLoginState extends FormState {
  /** Shown once to the office, to pass on; never kept anywhere. */
  temporaryPassword?: string;
  email?: string | null;
}

export async function addPortalLoginAction(
  partyId: string,
  _prev: PortalLoginState,
  form: FormData,
): Promise<PortalLoginState> {
  const parsed = portalUserInputSchema.safeParse({
    name: text(form, 'name'),
    email: text(form, 'email'),
    phone: text(form, 'phone'),
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  let made: PortalUserCreatedDto;
  try {
    made = await adminSend<PortalUserCreatedDto>(
      `/parties/${partyId}/portal-users`,
      'POST',
      parsed.data,
    );
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/parties/${partyId}`);
  return { temporaryPassword: made.temporaryPassword, email: made.user.email };
}

export async function resetPortalLoginAction(
  partyId: string,
  userId: string,
): Promise<PortalLoginState> {
  let made: PortalUserCreatedDto;
  try {
    made = await adminSend<PortalUserCreatedDto>(
      `/portal-users/${userId}/reset-password`,
      'POST',
      {},
    );
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/parties/${partyId}`);
  return { temporaryPassword: made.temporaryPassword, email: made.user.email };
}

export async function setPortalLoginActiveAction(
  partyId: string,
  userId: string,
  isActive: boolean,
): Promise<FormState> {
  try {
    await adminSend(`/portal-users/${userId}/active`, 'POST', { isActive });
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/parties/${partyId}`);
  return {};
}
