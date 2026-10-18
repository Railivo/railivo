// Tokens live only in httpOnly cookies, so page scripts can never read them.
// Shared by lib/session.ts and the proxy, so it has no other imports.
export const ACCESS_COOKIE = 'rl_at';
export const REFRESH_COOKIE = 'rl_rt';

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
} as const;
