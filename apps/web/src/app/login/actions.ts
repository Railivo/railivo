'use server';

import { ADMIN_PANEL_ROLES, hasAnyRole, type LoginResponse, loginSchema } from '@railivo/shared';
import { redirect } from 'next/navigation';
import { ApiError, apiFetch } from '@/lib/api';
import { config } from '@/lib/config';
import { setSessionCookies } from '@/lib/session';

export interface LoginState {
  error?: string;
  email?: string;
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '');
  const parsed = loginSchema.safeParse({
    tenantSlug: config.tenantSlug,
    email,
    password: String(formData.get('password') ?? ''),
  });
  if (!parsed.success) {
    return { error: 'Enter a valid email address and password.', email };
  }

  try {
    const session = await apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(parsed.data),
    });

    if (!hasAnyRole(session.user.roles, ADMIN_PANEL_ROLES)) {
      await apiFetch('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      return { error: 'This account does not have access to the admin panel.', email };
    }

    await setSessionCookies(session);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return { error: 'Incorrect email or password.', email };
    }
    if (error instanceof ApiError && error.status === 429) {
      return { error: 'Too many attempts. Wait a minute and try again.', email };
    }
    return { error: 'Railivo is not reachable right now. Try again shortly.', email };
  }

  redirect('/admin');
}
