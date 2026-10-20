'use server';

import { leaseholderInputSchema, leaseInputSchema, rupeesToPaise } from '@railivo/shared';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import {
  checkbox,
  customFieldsFrom,
  errorState,
  type FormState,
  text,
  zodFieldErrors,
} from '@/lib/forms';

export async function saveLeaseholderAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = leaseholderInputSchema.safeParse({
    customFields: customFieldsFrom(form),
    name: text(form, 'name'),
    contactName: text(form, 'contactName'),
    phone: text(form, 'phone'),
    email: text(form, 'email'),
    source: text(form, 'source'),
    viaAgentId: text(form, 'viaAgentId'),
    notes: text(form, 'notes'),
    isActive: checkbox(form, 'isActive'),
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  let savedId = id;
  try {
    if (id) {
      await adminSend(`/leaseholders/${id}`, 'PUT', parsed.data);
    } else {
      const created = await adminSend<{ id: string }>('/leaseholders', 'POST', parsed.data);
      savedId = created.id;
    }
  } catch (error) {
    return errorState(error);
  }
  // New leaseholders land on their page, ready for leases to be added.
  redirect(id ? '/admin/leaseholders' : `/admin/leaseholders/${savedId}`);
}

export async function saveLeaseAction(
  leaseholderId: string,
  leaseId: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const amount = text(form, 'leaseAmount');
  let leaseAmountPaise: number | null = null;
  if (amount) {
    try {
      leaseAmountPaise = rupeesToPaise(amount.replace(/,/g, ''));
    } catch {
      return {
        error: 'Please correct the highlighted fields.',
        fieldErrors: { leaseAmountPaise: 'Enter an amount in rupees, e.g. 450000' },
      };
    }
  }

  const parsed = leaseInputSchema.safeParse({
    leaseholderId,
    trainNumber: text(form, 'trainNumber'),
    trainName: text(form, 'trainName'),
    fromStationId: text(form, 'fromStationId'),
    toStationId: text(form, 'toStationId'),
    compartment: text(form, 'compartment'),
    capacityKg: text(form, 'capacityKg'),
    leaseAmountPaise,
    validFrom: text(form, 'validFrom'),
    validTo: text(form, 'validTo'),
    notes: text(form, 'notes'),
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }

  try {
    if (leaseId) await adminSend(`/leases/${leaseId}`, 'PUT', parsed.data);
    else await adminSend('/leases', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect(`/admin/leaseholders/${leaseholderId}`);
}

export async function deleteLeaseAction(leaseholderId: string, leaseId: string): Promise<void> {
  await adminSend(`/leases/${leaseId}`, 'DELETE');
  redirect(`/admin/leaseholders/${leaseholderId}`);
}
