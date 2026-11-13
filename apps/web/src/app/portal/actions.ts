'use server';

import {
  type PortalRequestDto,
  type PublicQuoteDto,
  portalBookingSchema,
  publicQuoteSchema,
} from '@railivo/shared';
import { redirect } from 'next/navigation';
import { shipmentRequestFromForm } from '@/app/book/form-values';
import { adminFetch, adminSend } from '@/lib/admin';
import { readKg } from '@/lib/amounts';
import { errorState, type FormState, zodFieldErrors } from '@/lib/forms';

/** An estimate from the rate master, for the signed-in customer's company. */
export async function portalQuoteAction(
  originStationId: string,
  destinationStationId: string,
  weightKg: string,
): Promise<PublicQuoteDto['estimate']> {
  const parsed = publicQuoteSchema.safeParse({
    originStationId,
    destinationStationId,
    weightGrams: readKg(weightKg).grams,
  });
  if (!parsed.success) return null;
  return adminFetch<PublicQuoteDto>('/portal/quote', {
    method: 'POST',
    body: JSON.stringify(parsed.data),
  })
    .then((r) => r.estimate)
    .catch(() => null);
}

/** A booking request from the portal (decision 0039): the office confirms and books it. */
export async function portalBookAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { values, unreadable } = shipmentRequestFromForm(form);
  const parsed = portalBookingSchema.safeParse(values);
  if (!parsed.success) {
    return {
      error: 'Please check the highlighted fields.',
      fieldErrors: { ...zodFieldErrors(parsed.error), ...unreadable },
    };
  }
  let made: PortalRequestDto;
  try {
    made = await adminSend<PortalRequestDto>('/portal/requests', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect(`/portal/requests?made=${encodeURIComponent(made.number)}`);
}
