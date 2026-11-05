'use server';

import { type LoginResponse, loginSchema } from '@railivo/shared';
import { redirect } from 'next/navigation';
import { ApiError, apiFetch, isApiUnavailable } from '@/lib/api';
import { config } from '@/lib/config';
import { homePathFor, setSessionCookies } from '@/lib/session';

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

  let home: string;
  try {
    const session = await apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(parsed.data),
    });

    home = homePathFor(session.user);
    if (home === '/no-access') {
      await apiFetch('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      return { error: 'This account does not have access yet. Contact the office.', email };
    }

    await setSessionCookies(session);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return { error: 'Incorrect email or password.', email };
    }
    if (error instanceof ApiError && error.status === 429) {
      // The account lock after repeated wrong passwords explains itself; the per-minute limit
      // gets wording for signing in.
      return {
        error: /failed attempts/i.test(error.message)
          ? error.message
          : 'Too many sign-in attempts. Please wait a minute and try again.',
        email,
      };
    }
    if (isApiUnavailable(error)) {
      return {
        error: 'Railivo is starting up, which can take up to a minute. Please try again shortly.',
        email,
      };
    }
    console.error('Login failed unexpectedly', error);
    return { error: 'Something went wrong on our side. Please try again.', email };
  }

  redirect(home);
}
