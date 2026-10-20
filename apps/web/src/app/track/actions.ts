'use server';

import { type PublicTracking, trackQuerySchema } from '@railivo/shared';
import { ApiError, apiFetch, isApiUnavailable } from '@/lib/api';
import { config } from '@/lib/config';
import { text, zodFieldErrors } from '@/lib/forms';

export interface TrackState {
  error?: string;
  fieldErrors?: Record<string, string>;
  result?: PublicTracking;
  /** What was typed, so the form keeps it after an error. */
  values?: { number: string; mobile: string };
}

/** Looks up a bilty for anyone with its number and the sender's or receiver's mobile. */
export async function trackAction(_prev: TrackState, form: FormData): Promise<TrackState> {
  const values = { number: text(form, 'number'), mobile: text(form, 'mobile') };
  const parsed = trackQuerySchema.safeParse(values);
  if (!parsed.success) return { values, fieldErrors: zodFieldErrors(parsed.error) };
  try {
    const result = await apiFetch<PublicTracking>(`/public/track/${config.tenantSlug}`, {
      method: 'POST',
      body: JSON.stringify(parsed.data),
    });
    return { values, result };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { values, error: error.message };
    if (error instanceof ApiError && error.status === 429) {
      return { values, error: 'Too many tries. Please wait a minute and try again.' };
    }
    if (isApiUnavailable(error)) {
      return {
        values,
        error: 'Tracking is starting up, which can take up to a minute. Please try again.',
      };
    }
    console.error('Tracking lookup failed', error);
    return { values, error: 'Something went wrong on our side. Please try again.' };
  }
}
