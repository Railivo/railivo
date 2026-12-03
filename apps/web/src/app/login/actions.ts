'use server';

import {
  isTwoStepChallenge,
  type LoginResponse,
  type LoginResult,
  loginSchema,
  twoStepLoginSchema,
} from '@railivo/shared';
import { redirect } from 'next/navigation';
import { ApiError, apiFetch, isApiUnavailable } from '@/lib/api';
import { homePathFor, setSessionCookies } from '@/lib/session';
import { currentSite } from '@/lib/site';

export interface LoginState {
  error?: string;
  email?: string;
  /** Another company's code, when signing in to it (decision 0074). */
  company?: string;
  /** The password was right; a code from the app is needed (decision 0027). */
  challenge?: string;
}

/** Turns a failed sign-in into words for the form. */
function failure(error: unknown, email: string, wrong: string): LoginState {
  if (error instanceof ApiError && error.status === 401) return { error: wrong, email };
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

/** Keeps the session, or refuses accounts that have nowhere to go; returns where to go. */
async function finish(session: LoginResponse): Promise<string | null> {
  const home = homePathFor(session.user);
  if (home === '/no-access') {
    await apiFetch('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
    return null;
  }
  await setSessionCookies(session);
  return home;
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '');
  // Another company using Railivo signs in with its own code; empty means this site's company.
  const company = String(formData.get('company') ?? '')
    .trim()
    .toLowerCase();
  const parsed = loginSchema.safeParse({
    tenantSlug: company || (await currentSite()).slug,
    email,
    password: String(formData.get('password') ?? ''),
  });
  if (!parsed.success) {
    return { error: 'Enter a valid email address and password.', email };
  }

  let home: string | null;
  try {
    const result = await apiFetch<LoginResult>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(parsed.data),
    });
    if (isTwoStepChallenge(result)) return { challenge: result.challenge, email };
    home = await finish(result);
  } catch (error) {
    return { ...failure(error, email, 'Incorrect email or password.'), company };
  }
  if (!home) return { error: 'This account does not have access yet. Contact the office.', email };
  redirect(home);
}

/** The second step: a code from the authenticator app, or a recovery code. */
export async function twoStepAction(prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = prev.email ?? '';
  const parsed = twoStepLoginSchema.safeParse({
    challenge: String(formData.get('challenge') ?? ''),
    code: String(formData.get('code') ?? ''),
  });
  if (!parsed.success) {
    return { ...prev, error: 'Enter the 6-digit code from your app, or a recovery code.' };
  }

  let home: string | null;
  try {
    const session = await apiFetch<LoginResponse>('/auth/login/two-step', {
      method: 'POST',
      body: JSON.stringify(parsed.data),
    });
    home = await finish(session);
  } catch (error) {
    // A challenge that has run out means starting again with the password.
    if (error instanceof ApiError && error.status === 401 && /again/i.test(error.message)) {
      return { error: error.message, email };
    }
    return {
      ...failure(error, email, 'That code is not right. Try the newest one in your app.'),
      challenge: prev.challenge,
    };
  }
  if (!home) return { error: 'This account does not have access yet. Contact the office.', email };
  redirect(home);
}
