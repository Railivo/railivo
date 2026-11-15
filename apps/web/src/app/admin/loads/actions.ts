'use server';

import {
  ewayUpdatedSchema,
  type LoadDto,
  loadBiltiesSchema,
  loadInputSchema,
  markLoadedSchema,
  missedTrainSchema,
  receiveSchema,
  statusNoteSchema,
  trainLateSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import {
  customFieldsFrom,
  errorState,
  type FormState,
  text,
  ticks,
  zodFieldErrors,
} from '@/lib/forms';

function invalid(error: Parameters<typeof zodFieldErrors>[0]): FormState {
  return { error: 'Please correct the highlighted fields.', fieldErrors: zodFieldErrors(error) };
}

export async function saveLoadAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const railway = text(form, 'bookingType') === 'RAILWAY';
  const mr = readRupees(railway ? '' : text(form, 'mrAmount'));
  const freight = readRupees(railway ? text(form, 'railwayFreight') : '');
  if (mr.error || freight.error) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: {
        ...(mr.error ? { mrAmountPaise: mr.error } : {}),
        ...(freight.error ? { railwayFreightPaise: freight.error } : {}),
      },
    };
  }
  const parsed = loadInputSchema.safeParse({
    customFields: customFieldsFrom(form),
    branchId: text(form, 'branchId'),
    originStationId: text(form, 'originStationId'),
    destinationStationId: text(form, 'destinationStationId'),
    trainNumber: text(form, 'trainNumber'),
    trainName: text(form, 'trainName'),
    departureDate: text(form, 'departureDate'),
    expectedArrivalDate: text(form, 'expectedArrivalDate'),
    bookingType: railway ? 'RAILWAY' : 'LEASE',
    leaseholderId: railway ? '' : text(form, 'leaseholderId'),
    leaseId: railway ? '' : text(form, 'leaseId'),
    railwayFreightPaise: freight.paise,
    originAgentId: text(form, 'originAgentId'),
    destinationAgentId: text(form, 'destinationAgentId'),
    pwbNumber: text(form, 'pwbNumber'),
    mrNumber: railway ? '' : text(form, 'mrNumber'),
    mrAmountPaise: mr.paise,
    notes: text(form, 'notes'),
  });
  if (!parsed.success) return invalid(parsed.error);

  let saved: LoadDto;
  try {
    saved = id
      ? await adminSend<LoadDto>(`/loads/${id}`, 'PUT', parsed.data)
      : await adminSend<LoadDto>('/loads', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect(`/admin/loads/${saved.id}`);
}

/** Runs one load action and refreshes the load page, staying on it. */
async function onLoad(
  id: string,
  path: string,
  body: unknown,
  success: string,
): Promise<FormState> {
  try {
    await adminSend(`/loads/${id}${path}`, 'POST', body);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/loads/${id}`);
  return { success };
}

export async function addBiltiesAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = loadBiltiesSchema.safeParse({ biltyIds: form.getAll('biltyId').map(String) });
  if (!parsed.success) return { error: 'Tick at least one bilty to add.' };
  const n = parsed.data.biltyIds.length;
  return onLoad(id, '/bilties', parsed.data, `${n} ${n === 1 ? 'bilty' : 'bilties'} added.`);
}

export async function removeBiltyAction(id: string, biltyId: string): Promise<FormState> {
  try {
    await adminSend(`/loads/${id}/bilties/${biltyId}`, 'DELETE');
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/loads/${id}`);
  return { success: 'Bilty taken off the load.' };
}

export async function markLoadedAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = markLoadedSchema.safeParse({
    reportedBy: text(form, 'reportedBy'),
    note: text(form, 'note'),
    confirmed: ticks(form),
  });
  if (!parsed.success) return invalid(parsed.error);
  return onLoad(id, '/loaded', parsed.data, 'Marked loaded. Next: enter the train number.');
}

/** The load missed its train and goes on another (decision 0057). */
export async function missedTrainAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = missedTrainSchema.safeParse({
    trainNumber: text(form, 'trainNumber'),
    trainName: text(form, 'trainName'),
    departureDate: text(form, 'departureDate'),
    expectedArrivalDate: text(form, 'expectedArrivalDate'),
    reason: text(form, 'reason'),
  });
  if (!parsed.success) return invalid(parsed.error);
  return onLoad(
    id,
    '/missed-train',
    parsed.data,
    `Moved to train ${parsed.data.trainNumber}. Customers are told when messages are on.`,
  );
}

/** The train is running late: the new expected arrival (decision 0058). */
export async function trainLateAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = trainLateSchema.safeParse({
    expectedArrivalDate: text(form, 'expectedArrivalDate'),
    reason: text(form, 'reason'),
  });
  if (!parsed.success) return invalid(parsed.error);
  return onLoad(
    id,
    '/late',
    parsed.data,
    'New arrival date saved. Customers are told when messages are on.',
  );
}

export async function loadStepAction(
  id: string,
  step: 'departed' | 'arrived' | 'cancel',
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = statusNoteSchema.safeParse({ note: text(form, 'note'), confirmed: ticks(form) });
  if (!parsed.success) return invalid(parsed.error);
  const messages = {
    departed: 'Marked in transit.',
    arrived: 'Marked arrived.',
    cancel: 'Load cancelled.',
  };
  return onLoad(id, `/${step}`, step === 'cancel' ? undefined : parsed.data, messages[step]);
}

export async function receiveAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const ids = form.getAll('biltyId').map(String);
  const parsed = receiveSchema.safeParse({
    biltyIds: ids.length ? ids : undefined,
    note: text(form, 'note'),
    confirmed: ticks(form),
  });
  if (!parsed.success) return invalid(parsed.error);
  return onLoad(id, '/receive', parsed.data, 'Received at destination.');
}

export async function ewayUpdatedAction(
  revalidate: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = ewayUpdatedSchema.safeParse({ biltyIds: form.getAll('biltyId').map(String) });
  if (!parsed.success) return { error: 'Tick the e-way bills you have updated.' };
  try {
    await adminSend('/bilties/eway-updated', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(revalidate);
  return { success: 'E-way bills marked updated.' };
}
