import { PERMISSION_AREAS, type PermissionArea } from '@railivo/shared';
import { unstable_rethrow } from 'next/navigation';
import type { z } from 'zod';
import { ApiError, isApiUnavailable } from './api';

/** What a server action returns to its form: a general error and/or per-field errors. */
export interface FormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  /** Set when the action succeeded but stays on the page. */
  success?: string;
}

/** Text value of a form field, trimmed. Missing fields become "". */
export function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

/** Checklist items ticked before a status step (workflow rules). */
export function ticks(form: FormData): string[] {
  return form.getAll('confirmed').map(String);
}

/** A typed position in a list (0 allowed); blank or not a number keeps `fallback`. */
export function orderNumber(value: string, fallback: number): number {
  const n = Number(value);
  return value !== '' && Number.isFinite(n) ? n : fallback;
}

export function checkbox(form: FormData, name: string): boolean {
  return form.get(name) === 'on';
}

/** First error message for each field. */
export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join('.') || '_';
    errors[key] ??= issue.message;
  }
  return errors;
}

/**
 * Turns an error from the API into something a form can show. Next.js redirects (e.g. to
 * /login when the session has ended) are re-thrown so they still happen.
 */
export function errorState(error: unknown): FormState {
  unstable_rethrow(error);
  if (error instanceof ApiError) {
    if (error.status === 400 && error.issues.length > 0) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of error.issues) fieldErrors[issue.path || '_'] ??= issue.message;
      return { error: 'Please correct the highlighted fields.', fieldErrors };
    }
    if (error.status === 403) return { error: "You don't have permission to do this." };
    if (error.status === 429)
      return { error: 'Too many tries. Please wait a minute and try again.' };
    if (error.status === 404 || error.status === 409 || error.status === 400) {
      return { error: error.message };
    }
    if (isApiUnavailable(error)) {
      return { error: 'Railivo is starting up, which can take up to a minute. Please try again.' };
    }
  }
  console.error('Unexpected error in form action', error);
  return { error: 'Something went wrong on our side. Please try again.' };
}

/** Reads a permission grid from a submitted form. Blank ("As role") areas are left out. */
export function readGrid(form: FormData, prefix = 'perm'): Partial<Record<PermissionArea, string>> {
  const out: Partial<Record<PermissionArea, string>> = {};
  for (const area of PERMISSION_AREAS) {
    const v = form.get(`${prefix}.${area}`);
    if (typeof v === 'string' && v) out[area] = v;
  }
  return out;
}

/** Custom field values a form sent as JSON in a hidden "customFields" field. */
export function customFieldsFrom(form: FormData): Record<string, unknown> {
  try {
    const parsed = JSON.parse(String(form.get('customFields') ?? '{}'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
