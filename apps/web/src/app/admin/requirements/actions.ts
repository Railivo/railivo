'use server';

import {
  type PartyAddressDto,
  type RequirementDto,
  requirementAssignSchema,
  requirementDeclineSchema,
  requirementInputSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminFetch, adminSend } from '@/lib/admin';
import { readKg, readRupees } from '@/lib/amounts';
import { checkbox, errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

export async function saveRequirementAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const kg = readKg(text(form, 'weightKg'));
  const value = readRupees(text(form, 'declaredValue'));
  if (kg.error)
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: { weightGrams: kg.error },
    };
  const parsed = requirementInputSchema.safeParse({
    source: text(form, 'source'),
    branchId: text(form, 'branchId'),
    mode: text(form, 'mode'),
    originStationId: text(form, 'originStationId'),
    destinationStationId: text(form, 'destinationStationId'),
    originCity: text(form, 'originCity'),
    destinationCity: text(form, 'destinationCity'),
    partyId: text(form, 'partyId'),
    customerName: text(form, 'customerName'),
    customerMobile: text(form, 'customerMobile'),
    customerEmail: text(form, 'customerEmail'),
    packages: text(form, 'packages'),
    weightGrams: kg.grams ?? '',
    goods: text(form, 'goods'),
    pickup: checkbox(form, 'pickup'),
    pickupAddress: text(form, 'pickupAddress'),
    pickupPincode: text(form, 'pickupPincode'),
    receiverName: text(form, 'receiverName'),
    receiverMobile: text(form, 'receiverMobile'),
    declaredValuePaise: value.paise ?? '',
    wantedBy: text(form, 'wantedBy'),
    notes: text(form, 'notes'),
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  let saved: RequirementDto;
  try {
    saved = id
      ? await adminSend<RequirementDto>(`/requirements/${id}`, 'PUT', parsed.data)
      : await adminSend<RequirementDto>('/requirements', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect(`/admin/requirements/${saved.id}`);
}

export async function assignRequirementAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const [assigneeType, assigneeId] = text(form, 'assignee').split(':');
  const parsed = requirementAssignSchema.safeParse({
    assigneeType,
    assigneeId,
    shareContact: checkbox(form, 'shareContact'),
    note: text(form, 'note'),
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return {
      error: 'Choose who takes it.',
      fieldErrors: {
        assignee: fieldErrors.assigneeId ?? fieldErrors.assigneeType ?? '',
        ...fieldErrors,
      },
    };
  }
  try {
    await adminSend(`/requirements/${id}/assign`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/requirements/${id}`);
  return { success: 'Assigned. Send them the details with the button above.' };
}

export async function declineRequirementAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = requirementDeclineSchema.safeParse({ reason: text(form, 'reason') });
  if (!parsed.success) {
    return { error: 'Say why it is declined.', fieldErrors: zodFieldErrors(parsed.error) };
  }
  try {
    await adminSend(`/requirements/${id}/decline`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/requirements/${id}`);
  return { success: 'Declined.' };
}

/** Take back from the assignee, or reopen a declined one: both return it to New. */
export async function moveRequirementAction(
  id: string,
  step: 'release' | 'reopen',
): Promise<FormState> {
  try {
    await adminSend(`/requirements/${id}/${step}`, 'POST', {});
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/requirements/${id}`);
  return {};
}

/** A customer's saved pickup places, for the requirement form (decision 0050). */
export async function partyPlacesAction(partyId: string): Promise<PartyAddressDto[]> {
  return adminFetch<PartyAddressDto[]>(`/parties/${encodeURIComponent(partyId)}/addresses`).catch(
    () => [],
  );
}
