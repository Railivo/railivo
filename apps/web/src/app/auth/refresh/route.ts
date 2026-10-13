import type { LoginResponse } from '@railivo/shared';
import { cookies } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';
import { apiFetch } from '@/lib/api';
import {
  clearSessionCookies,
  REFRESH_COOKIE,
  safeNextPath,
  setSessionCookies,
} from '@/lib/session';

/** Renews an expired access token using the refresh cookie, then returns the user to `next`. */
export async function GET(request: NextRequest) {
  const next = safeNextPath(request.nextUrl.searchParams.get('next'));
  const refreshToken = (await cookies()).get(REFRESH_COOKIE)?.value;

  if (refreshToken) {
    try {
      const session = await apiFetch<LoginResponse>('/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      });
      await setSessionCookies(session);
      return NextResponse.redirect(new URL(next, request.url));
    } catch {
      // Fall through to log in again.
    }
  }

  await clearSessionCookies();
  return NextResponse.redirect(new URL('/login', request.url));
}
