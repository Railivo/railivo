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
import { readKg, readRupees } from '@/lib/amounts';
import { ApiError, apiFetch, isApiUnavailable } from '@/lib/api';
import { config } from '@/lib/config';
import { checkbox, type FormState, text, zodFieldErrors } from '@/lib/forms';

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
  return apiFetch<PublicQuoteDto>(`/public/quote/${config.tenantSlug}`, {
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
  const kg = readKg(text(form, 'weightKg'));
  const value = readRupees(text(form, 'declaredValue'));
  const parsed = publicBookingSchema.safeParse({
    originStationId: text(form, 'originStationId'),
    destinationStationId: text(form, 'destinationStationId'),
    packages: text(form, 'packages'),
    weightGrams: kg.grams ?? '',
    goods: text(form, 'goods'),
    declaredValuePaise: value.paise ?? '',
    pickup: text(form, 'handover') === 'pickup',
    pickupAddress: text(form, 'pickupAddress'),
    pickupPincode: text(form, 'pickupPincode'),
    wantedBy: text(form, 'wantedBy'),
    name: text(form, 'name'),
    mobile: text(form, 'mobile'),
    email: text(form, 'email'),
    receiverName: text(form, 'receiverName'),
    receiverMobile: text(form, 'receiverMobile'),
    notes: text(form, 'notes'),
    acceptTerms: checkbox(form, 'acceptTerms'),
    website: text(form, 'website'),
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    if (kg.error) fieldErrors.weightGrams = kg.error;
    if (value.error) fieldErrors.declaredValuePaise = value.error;
    return { error: 'Please check the highlighted fields.', fieldErrors };
  }
  let made: PublicBookingDto;
  try {
    made = await apiFetch<PublicBookingDto>(`/public/book/${config.tenantSlug}`, {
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
      `/public/request-status/${config.tenantSlug}`,
      { method: 'POST', body: JSON.stringify(parsed.data) },
    );
    return { values, result };
  } catch (error) {
    return { values, ...failure(error) };
  }
}
