import 'server-only';
import {
  type AccessLevel,
  ADMIN_PANEL_ROLES,
  AGENT_AREA_ROLES,
  type AuthTokens,
  type AuthUser,
  can,
  hasAnyRole,
  LEASEHOLDER_AREA_ROLES,
  type PermissionArea,
  PORTAL_ROLES,
} from '@railivo/shared';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { ApiError, apiFetch } from './api';
import { ACCESS_COOKIE, sessionCookieOptions as cookieOptions, REFRESH_COOKIE } from './cookies';

export { ACCESS_COOKIE, REFRESH_COOKIE };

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

/** Where a user lands after logging in, based on their roles. */
export function homePathFor(user: AuthUser): string {
  if (user.mustChangePassword) return '/account/password';
  // Admin staff whose company requires two-step sign-in set it up first (decision 0027).
  if (user.twoStep?.setupRequired) return '/account/two-step';
  if (hasAnyRole(user.roles, ADMIN_PANEL_ROLES)) return '/admin';
  if (user.agentId && hasAnyRole(user.roles, AGENT_AREA_ROLES)) return '/agent';
  // The customer portal is part of some plans only (decision 0075).
  const portal = !user.features || user.features.includes('customerPortal');
  if (portal && user.partyId && hasAnyRole(user.roles, PORTAL_ROLES)) return '/portal';
  if (user.leaseholderId && hasAnyRole(user.roles, LEASEHOLDER_AREA_ROLES)) return '/leaseholder';
  return '/no-access';
}

/**
 * Returns the logged-in user (any role), or redirects to log in. An expired access token is
 * renewed via /auth/refresh, then the user comes back to `returnTo`.
 * Cached per request, so a layout and page can both call it with one API call.
 */
export const requireUser = cache(async (returnTo = '/admin') => {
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
  return { user, accessToken };
});

/** The logged-in admin-panel user; anyone else is sent to their own area. */
export const requireAdminUser = cache(async () => {
  const session = await requireUser('/admin');
  if (
    session.user.mustChangePassword ||
    session.user.twoStep?.setupRequired ||
    !hasAnyRole(session.user.roles, ADMIN_PANEL_ROLES)
  ) {
    redirect(homePathFor(session.user));
  }
  return session;
});

/** The logged-in agent or station-staff user; anyone else is sent to their own area. */
export const requireAgentUser = cache(async () => {
  const session = await requireUser('/agent');
  const { user } = session;
  if (
    user.mustChangePassword ||
    user.twoStep?.setupRequired ||
    !user.agentId ||
    !hasAnyRole(user.roles, AGENT_AREA_ROLES)
  ) {
    redirect(homePathFor(user));
  }
  return session;
});

/** The logged-in business customer (decision 0038); anyone else is sent to their own area. */
export const requirePortalUser = cache(async () => {
  const session = await requireUser('/portal');
  const { user } = session;
  if (user.mustChangePassword || !user.partyId || !hasAnyRole(user.roles, PORTAL_ROLES)) {
    redirect(homePathFor(user));
  }
  return session;
});

/** The logged-in leaseholder (decision 0041); anyone else is sent to their own area. */
export const requireLeaseholderUser = cache(async () => {
  const session = await requireUser('/leaseholder');
  const { user } = session;
  if (
    user.mustChangePassword ||
    !user.leaseholderId ||
    !hasAnyRole(user.roles, LEASEHOLDER_AREA_ROLES)
  ) {
    redirect(homePathFor(user));
  }
  return session;
});

/** Whether the logged-in admin-panel user has `level` access to `area` (docs/PLAN.md 9b). */
export async function userCan(area: PermissionArea, level: AccessLevel = 'VIEW') {
  const { user } = await requireAdminUser();
  return can(user.permissions, area, level);
}

/**
 * For layouts and pages: the admin-panel user, if they have at least one of the given
 * permissions; anyone else sees the no-access page. The API checks again on every call.
 */
export async function requirePermission(...checks: [PermissionArea, AccessLevel][]) {
  const session = await requireAdminUser();
  if (!checks.some(([area, level]) => can(session.user.permissions, area, level))) {
    redirect(`/admin/denied?area=${checks[0]?.[0] ?? ''}`);
  }
  return session;
}
