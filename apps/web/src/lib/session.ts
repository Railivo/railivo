import 'server-only';
import { ADMIN_PANEL_ROLES, type AuthTokens, type AuthUser, hasAnyRole } from '@railivo/shared';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { ApiError, apiFetch } from './api';
import { config } from './config';

// Tokens live only in httpOnly cookies, so page scripts can never read them.
export const ACCESS_COOKIE = 'rl_at';
export const REFRESH_COOKIE = 'rl_rt';

const cookieOptions = {
  httpOnly: true,
  secure: config.isProduction,
  sameSite: 'lax',
  path: '/',
} as const;

/** Only call from a Server Action or Route Handler (Next.js can't set cookies while rendering). */
export async function setSessionCookies(tokens: AuthTokens) {
  const store = await cookies();
  store.set(ACCESS_COOKIE, tokens.accessToken, {
    ...cookieOptions,
    maxAge: tokens.accessTokenExpiresIn,
  });
  store.set(REFRESH_COOKIE, tokens.refreshToken, {
    ...cookieOptions,
    maxAge: tokens.refreshTokenExpiresIn,
  });
}

export async function clearSessionCookies() {
  const store = await cookies();
  store.delete(ACCESS_COOKIE);
  store.delete(REFRESH_COOKIE);
}

/** Only allow redirects to paths on this site, never to another domain. */
export function safeNextPath(next: string | null | undefined, fallback = '/admin'): string {
  if (!next?.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) {
    return fallback;
  }
  return next;
}

/**
 * Returns the logged-in admin-panel user, or redirects to log in (or to /no-access for other roles).
 * An expired access token is renewed via /auth/refresh, then the user comes back to `returnTo`.
 * Cached per request, so a layout and page can both call it with one API call.
 */
export const requireAdminUser = cache(async (returnTo = '/admin') => {
  const store = await cookies();
  const accessToken = store.get(ACCESS_COOKIE)?.value;
  const hasRefresh = Boolean(store.get(REFRESH_COOKIE)?.value);
  const refreshUrl = `/auth/refresh?next=${encodeURIComponent(returnTo)}`;

  if (!accessToken) {
    redirect(hasRefresh ? refreshUrl : '/login');
  }

  let user: AuthUser;
  try {
    user = await apiFetch<AuthUser>('/auth/me', { accessToken });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      redirect(hasRefresh ? refreshUrl : '/login');
    }
    throw error;
  }

  if (!hasAnyRole(user.roles, ADMIN_PANEL_ROLES)) {
    redirect('/no-access');
  }

  return { user, accessToken };
});
