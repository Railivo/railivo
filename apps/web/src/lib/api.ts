import 'server-only';
import { headers } from 'next/headers';
import { config } from './config';

export interface ApiIssue {
  path: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Field-level validation problems, when the API rejected the input. */
    readonly issues: ApiIssue[] = [],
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

/**
 * Calls the API and returns the raw response, throwing ApiError for failures. Used directly for
 * file downloads; everything else uses apiFetch.
 */
export async function apiResponse(
  path: string,
  { accessToken, ...init }: RequestInit & { accessToken?: string } = {},
): Promise<Response> {
  const ip = config.proxySharedSecret ? await visitorIp() : undefined;

  let res: Response;
  try {
    res = await fetch(`${config.apiUrl}${path}`, {
      ...init,
      cache: 'no-store',
      headers: {
        // Uploads let fetch set the multipart boundary itself.
        ...(init.body instanceof FormData ? {} : { 'content-type': 'application/json' }),
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
        ...(config.proxySharedSecret && ip
          ? { 'x-railivo-proxy-secret': config.proxySharedSecret, 'x-railivo-client-ip': ip }
          : {}),
        ...init.headers,
      },
    });
  } catch (error) {
    console.error(`API request ${path} failed to connect`, error);
    throw new ApiError(503, 'The Railivo API could not be reached');
  }

  if (!res.ok) {
    let message = res.statusText;
    let issues: ApiIssue[] = [];
    try {
      const body = (await res.json()) as { message?: unknown; issues?: unknown };
      if (typeof body.message === 'string') message = body.message;
      if (Array.isArray(body.issues)) issues = body.issues as ApiIssue[];
    } catch {
      // Not JSON; keep the status text.
    }
    throw new ApiError(res.status, message, issues);
  }
  return res;
}

/** Calls the Railivo API from the web server. Browsers never talk to the API directly. */
export async function apiFetch<T>(
  path: string,
  init: RequestInit & { accessToken?: string } = {},
): Promise<T> {
  const res = await apiResponse(path, init);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Status codes that mean the API is starting up or briefly unavailable, not a real error. */
export function isApiUnavailable(error: unknown): boolean {
  return error instanceof ApiError && [502, 503, 504].includes(error.status);
}

/**
 * Starts waking the API without waiting for it. On free hosting the API sleeps when idle and
 * takes up to ~2 minutes to start, so pages that are about to need it call this early.
 */
export function wakeApi(): void {
  fetch(`${config.apiUrl}/health`, { cache: 'no-store' }).catch(() => {
    // Best effort; the real request reports any problem.
  });
}
