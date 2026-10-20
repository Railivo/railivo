'use server';

import {
  type InvoiceDto,
  invoiceCancelSchema,
  invoiceInputSchema,
  invoicePaymentSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

function invalid(error: Parameters<typeof zodFieldErrors>[0]): FormState {
  return { error: 'Please correct the highlighted fields.', fieldErrors: zodFieldErrors(error) };
}

export async function createInvoiceAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = invoiceInputSchema.safeParse({
    branchId: text(form, 'branchId'),
    partyId: text(form, 'partyId'),
    invoiceDate: text(form, 'invoiceDate'),
    periodFrom: text(form, 'periodFrom'),
    periodTo: text(form, 'periodTo'),
    dueInDays: text(form, 'dueInDays') || 15,
    biltyIds: form.getAll('biltyId').map(String),
    notes: text(form, 'notes'),
  });
  if (!parsed.success) return invalid(parsed.error);
  let saved: InvoiceDto;
  try {
    saved = await adminSend<InvoiceDto>('/invoices', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect(`/admin/invoices/${saved.id}`);
}

export async function payInvoiceAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const amount = readRupees(text(form, 'amount'));
  const tds = readRupees(text(form, 'tds'));
  if (amount.error || !amount.paise || tds.error) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: {
        ...(amount.error || !amount.paise
          ? { amountPaise: amount.error ?? 'Enter the amount received' }
          : {}),
        ...(tds.error ? { tdsPaise: tds.error } : {}),
      },
    };
  }
  const parsed = invoicePaymentSchema.safeParse({
    amountPaise: amount.paise,
    tdsPaise: tds.paise ?? 0,
    mode: text(form, 'mode'),
    reference: text(form, 'reference'),
    receivedOn: text(form, 'receivedOn'),
    note: text(form, 'note'),
  });
  if (!parsed.success) return invalid(parsed.error);
  try {
    await adminSend(`/invoices/${id}/payments`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/invoices/${id}`);
  return { success: 'Payment recorded. The receipt is in the list below.' };
}

export async function cancelInvoiceAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = invoiceCancelSchema.safeParse({ reason: text(form, 'reason') });
  if (!parsed.success) return invalid(parsed.error);
  try {
    await adminSend(`/invoices/${id}/cancel`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/invoices/${id}`);
  return { success: 'Bill cancelled. Its bilties can be billed again.' };
}
