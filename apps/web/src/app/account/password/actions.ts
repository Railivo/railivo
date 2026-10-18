'use server';

import { changePasswordSchema, type LoginResponse } from '@railivo/shared';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ApiError, apiFetch } from '@/lib/api';
import { ACCESS_COOKIE } from '@/lib/cookies';
import { errorState, type FormState, zodFieldErrors } from '@/lib/forms';
import { homePathFor, setSessionCookies } from '@/lib/session';

export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const newPassword = String(form.get('newPassword') ?? '');
  if (newPassword !== String(form.get('confirmPassword') ?? '')) {
    return { fieldErrors: { confirmPassword: 'The two new passwords do not match' } };
  }
  const parsed = changePasswordSchema.safeParse({
    currentPassword: String(form.get('currentPassword') ?? ''),
    newPassword,
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) redirect('/login');

  let home: string;
  try {
    // Changing the password ends every old session; the API returns a fresh one.
    const session = await apiFetch<LoginResponse>('/auth/change-password', {
      method: 'POST',
      accessToken,
      body: JSON.stringify(parsed.data),
    });
    await setSessionCookies(session);
    home = homePathFor(session.user);
  } catch (error) {
    if (error instanceof ApiError && error.status === 400 && error.issues.length === 0) {
      return { fieldErrors: { currentPassword: error.message } };
    }
    return errorState(error);
  }
  redirect(home);
}
