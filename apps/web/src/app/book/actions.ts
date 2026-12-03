'use server';

import {
  type PublicBookingDto,
  type PublicQuoteDto,
  type PublicRequestStatusDto,
  publicBookingSchema,
  publicQuoteSchema,
  requestStatusQuerySchema,
} from '@railivo/shared';
import { redirect } from 'next/navigation';
import { readKg } from '@/lib/amounts';
import { ApiError, apiFetch, isApiUnavailable } from '@/lib/api';
import { type FormState, text, zodFieldErrors } from '@/lib/forms';
import { currentSite } from '@/lib/site';
import { shipmentRequestFromForm } from './form-values';

/** A price estimate from the rate master, or null when there is none for the route. */
export async function quoteAction(
  originStationId: string,
  destinationStationId: string,
  weightKg: string,
): Promise<PublicQuoteDto['estimate']> {
  const kg = readKg(weightKg);
  const parsed = publicQuoteSchema.safeParse({
    originStationId,
    destinationStationId,
    weightGrams: kg.grams,
  });
  if (!parsed.success) return null;
  return apiFetch<PublicQuoteDto>(`/public/quote/${(await currentSite()).slug}`, {
    method: 'POST',
    body: JSON.stringify(parsed.data),
  })
    .then((r) => r.estimate)
    .catch(() => null);
}

function failure(error: unknown): FormState {
  if (error instanceof ApiError && error.status === 429) {
    return { error: 'Too many tries. Please wait a minute and try again.' };
  }
  if (error instanceof ApiError && error.status < 500) return { error: error.message };
  if (isApiUnavailable(error)) {
    return { error: 'Booking is starting up, which can take up to a minute. Please try again.' };
  }
  console.error('Online booking failed', error);
  return { error: 'Something went wrong on our side. Please try again, or call us.' };
}

/** Sends the request to the office (decision 0037); the customer is called to confirm. */
export async function bookAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { values, unreadable } = shipmentRequestFromForm(form);
  const parsed = publicBookingSchema.safeParse({
    ...values,
    name: text(form, 'name'),
    mobile: text(form, 'mobile'),
    email: text(form, 'email'),
    website: text(form, 'website'),
  });
  if (!parsed.success) {
    return {
      error: 'Please check the highlighted fields.',
      fieldErrors: { ...zodFieldErrors(parsed.error), ...unreadable },
    };
  }
  let made: PublicBookingDto;
  try {
    made = await apiFetch<PublicBookingDto>(`/public/book/${(await currentSite()).slug}`, {
      method: 'POST',
      body: JSON.stringify(parsed.data),
    });
  } catch (error) {
    return failure(error);
  }
  redirect(`/book/done?n=${encodeURIComponent(made.number)}`);
}

export interface StatusState extends FormState {
  result?: PublicRequestStatusDto;
  values?: { number: string; mobile: string };
}

export async function requestStatusAction(
  _prev: StatusState,
  form: FormData,
): Promise<StatusState> {
  const values = { number: text(form, 'number'), mobile: text(form, 'mobile') };
  const parsed = requestStatusQuerySchema.safeParse(values);
  if (!parsed.success) return { values, fieldErrors: zodFieldErrors(parsed.error) };
  try {
    const result = await apiFetch<PublicRequestStatusDto>(
      `/public/request-status/${(await currentSite()).slug}`,
      { method: 'POST', body: JSON.stringify(parsed.data) },
    );
    return { values, result };
  } catch (error) {
    return { values, ...failure(error) };
  }
}
