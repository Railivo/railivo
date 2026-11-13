'use server';

import {
  type AgreedRateDto,
  type BiltyDto,
  biltyCancelSchema,
  biltyInputSchema,
  type RateDto,
  type StationDto,
  type StationRef,
  stationInputSchema,
} from '@railivo/shared';
import { redirect } from 'next/navigation';
import { adminFetch, adminSend } from '@/lib/admin';
import { errorState, type FormState, zodFieldErrors } from '@/lib/forms';

/** The billed customer's agreed rate for this route from an accepted quotation, or null. */
export async function agreedRateAction(q: {
  partyId: string;
  mode: string;
  date: string;
  originStationId: string;
  destinationStationId: string;
  originCity: string;
  destinationCity: string;
}): Promise<AgreedRateDto | null> {
  const query = new URLSearchParams(q);
  return adminFetch<{ rate: AgreedRateDto | null }>(`/quotations/agreed-rate?${query}`)
    .then((r) => r.rate)
    .catch(() => null);
}

/** The rail rate in the master for a station pair, or null if there is none. */
export async function railRateAction(
  originStationId: string,
  destinationStationId: string,
): Promise<{ ratePerKgPaise: number; minChargePaise: number | null } | null> {
  const query = new URLSearchParams({ originStationId, destinationStationId });
  const rates = await adminFetch<RateDto[]>(`/rates?${query}`);
  const rate = rates.find((r) => r.isActive);
  return rate ? { ratePerKgPaise: rate.ratePerKgPaise, minChargePaise: rate.minChargePaise } : null;
}

/** The form sends the bilty as JSON in a hidden "payload" field (it has nested parties and charges). */
export async function saveBiltyAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  let payload: unknown;
  try {
    payload = JSON.parse(String(form.get('payload') ?? ''));
  } catch {
    return { error: 'The form could not be read. Please reload the page and try again.' };
  }
  const parsed = biltyInputSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  let saved: BiltyDto;
  try {
    saved = id
      ? await adminSend<BiltyDto>(`/bilties/${id}`, 'PUT', parsed.data)
      : await adminSend<BiltyDto>('/bilties', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  // Quick bilty: straight to the print, which opens the print dialog by itself.
  if (!id && form.get('quick') === '1') redirect(`/print/bilty/${saved.id}?quick=1`);
  redirect(`/admin/bilties/${saved.id}${id ? '' : '?created=1'}`);
}

export async function cancelBiltyAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = biltyCancelSchema.safeParse({ reason: String(form.get('reason') ?? '') });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend(`/bilties/${id}/cancel`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect(`/admin/bilties/${id}`);
}

/**
 * Adds a station typed on the bilty form to the station master (needs edit access to
 * stations), so the bilty can use it straight away.
 */
export async function quickAddStationAction(input: {
  code: string;
  name: string;
  cityName: string;
}): Promise<{ station?: StationRef; error?: string; fieldErrors?: Record<string, string> }> {
  const parsed = stationInputSchema.safeParse({ ...input, isActive: true });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  try {
    const s = await adminSend<StationDto>('/stations', 'POST', parsed.data);
    return { station: { id: s.id, code: s.code, name: s.name, city: s.city } };
  } catch (error) {
    const state = errorState(error);
    return { error: state.error, fieldErrors: state.fieldErrors };
  }
}
