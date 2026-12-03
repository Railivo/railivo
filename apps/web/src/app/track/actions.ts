'use server';

import {
  type PublicClaimDto,
  type PublicTracking,
  publicClaimSchema,
  trackQuerySchema,
} from '@railivo/shared';
import { readRupees } from '@/lib/amounts';
import { ApiError, apiFetch, isApiUnavailable } from '@/lib/api';
import { text, zodFieldErrors } from '@/lib/forms';
import { currentSite } from '@/lib/site';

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
    const result = await apiFetch<PublicTracking>(`/public/track/${(await currentSite()).slug}`, {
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

export interface ComplaintState {
  error?: string;
  fieldErrors?: Record<string, string>;
  claim?: PublicClaimDto;
}

/** A complaint from the tracking page, checked again by the API (decision 0063). */
export async function complaintAction(
  lookup: { number: string; mobile: string },
  _prev: ComplaintState,
  form: FormData,
): Promise<ComplaintState> {
  const amount = readRupees(text(form, 'claimed'));
  if (amount.error) return { fieldErrors: { claimedPaise: amount.error } };
  const parsed = publicClaimSchema.safeParse({
    ...lookup,
    kind: text(form, 'kind'),
    description: text(form, 'description'),
    claimedPaise: amount.paise ?? undefined,
    name: text(form, 'name'),
  });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  try {
    const claim = await apiFetch<PublicClaimDto>(`/public/claims/${(await currentSite()).slug}`, {
      method: 'POST',
      body: JSON.stringify(parsed.data),
    });
    return { claim };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 400 || error.status === 404)) {
      return { error: error.message };
    }
    if (error instanceof ApiError && error.status === 429) {
      return { error: 'Too many tries. Please wait a minute and try again.' };
    }
    console.error('Complaint from tracking failed', error);
    return { error: 'Something went wrong on our side. Please try again, or call the office.' };
  }
}
