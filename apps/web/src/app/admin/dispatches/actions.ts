'use server';

import {
  type DispatchDto,
  dispatchBiltiesSchema,
  dispatchInputSchema,
  dispatchUpdateSchema,
  hubReceiveSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';
import { count } from '@/lib/text';

function invalid(error: Parameters<typeof zodFieldErrors>[0]): FormState {
  return { error: 'Please correct the highlighted fields.', fieldErrors: zodFieldErrors(error) };
}

function details(form: FormData) {
  return {
    agentId: text(form, 'agentId'),
    sentOn: text(form, 'sentOn'),
    vehicleNumber: text(form, 'vehicleNumber'),
    transporter: text(form, 'transporter'),
    driverMobile: text(form, 'driverMobile'),
    notes: text(form, 'notes'),
  };
}

export async function createDispatchAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = dispatchInputSchema.safeParse({
    branchId: text(form, 'branchId'),
    hubId: text(form, 'hubId'),
    ...details(form),
    biltyIds: form.getAll('biltyId').map(String),
  });
  if (!parsed.success) return invalid(parsed.error);
  let saved: DispatchDto;
  try {
    saved = await adminSend<DispatchDto>('/hub-dispatches', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect(`/admin/dispatches/${saved.id}`);
}

export async function updateDispatchAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = dispatchUpdateSchema.safeParse(details(form));
  if (!parsed.success) return invalid(parsed.error);
  try {
    await adminSend(`/hub-dispatches/${id}`, 'PUT', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect(`/admin/dispatches/${id}`);
}

/** Runs one dispatch action and refreshes its page, staying on it. */
async function onDispatch(
  id: string,
  path: string,
  body: unknown,
  success: string,
): Promise<FormState> {
  try {
    await adminSend(`/hub-dispatches/${id}${path}`, 'POST', body);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/dispatches/${id}`);
  return { success };
}

export async function receiveAtHubAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const ids = form.getAll('biltyId').map(String);
  if (!ids.length) return { error: 'Tick the bilties that reached the hub.' };
  const parsed = hubReceiveSchema.safeParse({ biltyIds: ids, note: text(form, 'note') });
  if (!parsed.success) return invalid(parsed.error);
  return onDispatch(
    id,
    '/receive',
    parsed.data,
    `${count(ids.length, 'bilty', 'bilties')} received at the hub.`,
  );
}

export async function addToDispatchAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = dispatchBiltiesSchema.safeParse({ biltyIds: form.getAll('biltyId').map(String) });
  if (!parsed.success) return { error: 'Tick at least one bilty to add.' };
  return onDispatch(
    id,
    '/bilties',
    parsed.data,
    `${count(parsed.data.biltyIds.length, 'bilty', 'bilties')} added.`,
  );
}

export async function cancelDispatchAction(id: string): Promise<FormState> {
  return onDispatch(
    id,
    '/cancel',
    undefined,
    'Dispatch cancelled. Its bilties are back with the branch.',
  );
}

export async function removeFromDispatchAction(id: string, biltyId: string): Promise<FormState> {
  try {
    await adminSend(`/hub-dispatches/${id}/bilties/${biltyId}`, 'DELETE');
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/dispatches/${id}`);
  return { success: 'Bilty taken off the dispatch.' };
}
