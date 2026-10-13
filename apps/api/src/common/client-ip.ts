import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { Request } from 'express';

export const PROXY_SECRET_HEADER = 'x-railivo-proxy-secret';
export const CLIENT_IP_HEADER = 'x-railivo-client-ip';

declare global {
  namespace Express {
    interface Request {
      /** The visitor's IP, set once per request by `resolveClientIp`. */
      clientIp?: string;
    }
  }
}

function secretMatches(given: string | undefined, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The web server calls the API on behalf of visitors, so every request would otherwise appear
 * to come from the web server. It forwards the visitor's IP together with a shared secret; the
 * forwarded IP is trusted only when the secret matches, so nobody else can fake it.
 */
export function resolveClientIp(request: Request, proxySecret: string | undefined): string {
  if (proxySecret && secretMatches(request.get(PROXY_SECRET_HEADER), proxySecret)) {
    const forwarded = request.get(CLIENT_IP_HEADER)?.trim();
    if (forwarded && isIP(forwarded)) return forwarded;
  }
  return request.ip ?? 'unknown';
}
