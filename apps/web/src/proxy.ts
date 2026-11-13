import type { LoginResponse } from '@railivo/shared';
import { type NextRequest, NextResponse } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, sessionCookieOptions } from './lib/cookies';

/** Renew a little before expiry, so a request never starts with a token about to lapse. */
const RENEW_BEFORE_SECONDS = 60;

/** Reads the expiry from the access token. The API verifies the signature; this only decides timing. */
function expiresSoon(accessToken: string | undefined): boolean {
  if (!accessToken) return true;
  try {
    const payload = JSON.parse(
      Buffer.from(accessToken.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as { exp?: number };
    return !payload.exp || payload.exp - Date.now() / 1000 < RENEW_BEFORE_SECONDS;
  } catch {
    return true;
  }
}

async function refresh(request: NextRequest, refreshToken: string) {
  const apiUrl = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
  const secret = process.env.PROXY_SHARED_SECRET;
  const ip =
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('true-client-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  try {
    const res = await fetch(`${apiUrl}/auth/refresh`, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'content-type': 'application/json',
        ...(secret && ip ? { 'x-railivo-proxy-secret': secret, 'x-railivo-client-ip': ip } : {}),
      },
      body: JSON.stringify({ refreshToken }),
    });
    return res.ok ? ((await res.json()) as LoginResponse) : null;
  } catch {
    return null;
  }
}

/**
 * Keeps admin sessions alive: when the 15-minute access token has expired (or is about to)
 * and a refresh token exists, renews both before the page or form action runs. The new
 * token is passed to this request and saved in the browser for the next ones.
 * Pages still check the session themselves (lib/session.ts); this only renews it.
 */
export async function proxy(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken || !expiresSoon(request.cookies.get(ACCESS_COOKIE)?.value)) {
    return NextResponse.next();
  }

  const session = await refresh(request, refreshToken);
  if (!session) {
    // Leave the cookies alone: another tab may have just renewed them. The page will send the
    // visitor to log in if the session really has ended.
    return NextResponse.next();
  }

  request.cookies.set(ACCESS_COOKIE, session.accessToken);
  request.cookies.set(REFRESH_COOKIE, session.refreshToken);
  const response = NextResponse.next({ request: { headers: request.headers } });
  response.cookies.set(ACCESS_COOKIE, session.accessToken, {
    ...sessionCookieOptions,
    maxAge: session.accessTokenExpiresIn,
  });
  response.cookies.set(REFRESH_COOKIE, session.refreshToken, {
    ...sessionCookieOptions,
    maxAge: session.refreshTokenExpiresIn,
  });
  return response;
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/print/:path*',
    '/agent/:path*',
    '/account/:path*',
    '/portal/:path*',
    '/leaseholder/:path*',
  ],
};
