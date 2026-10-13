import 'server-only';
import { headers } from 'next/headers';
import { config } from './config';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * The visitor's IP as seen by our host. Cloudflare-style headers are set by the edge (not the
 * visitor), so they're preferred; otherwise the first X-Forwarded-For entry.
 */
async function visitorIp(): Promise<string | undefined> {
  const h = await headers();
  return (
    h.get('cf-connecting-ip') ??
    h.get('true-client-ip') ??
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    undefined
  );
}

/** Calls the Railivo API from the web server. Browsers never talk to the API directly. */
export async function apiFetch<T>(
  path: string,
  { accessToken, ...init }: RequestInit & { accessToken?: string } = {},
): Promise<T> {
  const ip = config.proxySharedSecret ? await visitorIp() : undefined;

  let res: Response;
  try {
    res = await fetch(`${config.apiUrl}${path}`, {
      ...init,
      cache: 'no-store',
      headers: {
        'content-type': 'application/json',
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
        ...(config.proxySharedSecret && ip
          ? { 'x-railivo-proxy-secret': config.proxySharedSecret, 'x-railivo-client-ip': ip }
          : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(503, 'The Railivo API could not be reached');
  }

  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = (await res.json()) as { message?: unknown };
      if (typeof body.message === 'string') message = body.message;
    } catch {
      // Not JSON; keep the status text.
    }
    throw new ApiError(res.status, message);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
