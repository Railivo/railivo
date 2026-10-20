import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ApiError, apiFetch } from './api';
import { ACCESS_COOKIE } from './cookies';

/**
 * Calls the API as the logged-in admin user, from a page or server action under /admin.
 * The proxy has already renewed the token if it was expiring; a 401 here means the session
 * has really ended.
 */
export async function adminFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) redirect('/login');
  try {
    return await apiFetch<T>(path, { ...init, accessToken });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect('/login');
    throw error;
  }
}

/** Sends a file (multipart form) to the API as the logged-in admin user. */
export function adminUpload<T>(path: string, form: FormData) {
  return adminFetch<T>(path, { method: 'POST', body: form });
}

export function adminSend<T>(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) {
  return adminFetch<T>(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
