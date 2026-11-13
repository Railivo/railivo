'use server';

import { type PortalUserCreatedDto, portalUserInputSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

/** Whose logins: a customer's portal (decision 0038) or a leaseholder's area (decision 0041). */
export interface LoginOwner {
  kind: 'PARTY' | 'LEASEHOLDER';
  id: string;
}

const listPath = (o: LoginOwner) =>
  o.kind === 'PARTY' ? `/parties/${o.id}/portal-users` : `/leaseholders/${o.id}/logins`;
const pagePath = (o: LoginOwner) =>
  o.kind === 'PARTY' ? `/admin/parties/${o.id}` : `/admin/leaseholders/${o.id}`;

export interface PortalLoginState extends FormState {
  /** Shown once to the office, to pass on; never kept anywhere. */
  temporaryPassword?: string;
  email?: string | null;
}

export async function addPortalLoginAction(
  owner: LoginOwner,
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
    made = await adminSend<PortalUserCreatedDto>(listPath(owner), 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(pagePath(owner));
  return { temporaryPassword: made.temporaryPassword, email: made.user.email };
}

export async function resetPortalLoginAction(
  owner: LoginOwner,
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
  revalidatePath(pagePath(owner));
  return { temporaryPassword: made.temporaryPassword, email: made.user.email };
}

export async function setPortalLoginActiveAction(
  owner: LoginOwner,
  userId: string,
  isActive: boolean,
): Promise<FormState> {
  try {
    await adminSend(`/portal-users/${userId}/active`, 'POST', { isActive });
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(pagePath(owner));
  return {};
}
