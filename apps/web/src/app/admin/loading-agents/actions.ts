'use server';

import {
  approveChargesSchema,
  BILLING_CYCLES,
  type BillingCycle,
  cancelLoadingPaymentSchema,
  loadingChargeInputSchema,
  loadingPaymentInputSchema,
  rejectChargeSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';
import { count } from '@/lib/text';

function invalid(error: Parameters<typeof zodFieldErrors>[0]): FormState {
  return { error: 'Please correct the highlighted fields.', fieldErrors: zodFieldErrors(error) };
}

async function send(
  path: string,
  body: unknown,
  success: string,
  revalidate: string[],
): Promise<FormState> {
  try {
    await adminSend(path, 'POST', body);
  } catch (error) {
    return errorState(error);
  }
  for (const p of revalidate) revalidatePath(p);
  return { success };
}

/** A charge on a load or dispatch, entered from its page. */
export async function addChargeAction(
  target: { loadId?: string; dispatchId?: string },
  revalidate: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const amount = readRupees(text(form, 'amount'));
  if (amount.error || !amount.paise) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: { amountPaise: amount.error ?? 'Enter an amount' },
    };
  }
  const parsed = loadingChargeInputSchema.safeParse({
    agentId: text(form, 'agentId'),
    ...target,
    type: text(form, 'type'),
    amountPaise: amount.paise,
    chargedOn: text(form, 'chargedOn'),
    note: text(form, 'note'),
  });
  if (!parsed.success) return invalid(parsed.error);
  return send('/loading-charges', parsed.data, 'Charge added.', [
    revalidate,
    '/admin/loading-agents',
  ]);
}

export async function approveChargesAction(
  revalidate: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = approveChargesSchema.safeParse({ chargeIds: form.getAll('chargeId').map(String) });
  if (!parsed.success) return { error: 'Tick the charges to approve.' };
  return send(
    '/loading-charges/approve',
    parsed.data,
    `${count(parsed.data.chargeIds.length, 'charge', 'charges')} approved.`,
    [revalidate, '/admin/loading-agents'],
  );
}

export async function rejectChargeAction(
  id: string,
  revalidate: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = rejectChargeSchema.safeParse({ reason: text(form, 'reason') });
  if (!parsed.success) return invalid(parsed.error);
  return send(`/loading-charges/${id}/reject`, parsed.data, 'Charge rejected.', [
    revalidate,
    '/admin/loading-agents',
  ]);
}

export async function payAgentAction(
  agentId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const amount = readRupees(text(form, 'amount'));
  if (amount.error || !amount.paise) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: { amountPaise: amount.error ?? 'Enter an amount' },
    };
  }
  const parsed = loadingPaymentInputSchema.safeParse({
    agentId,
    amountPaise: amount.paise,
    paidOn: text(form, 'paidOn'),
    mode: text(form, 'mode'),
    reference: text(form, 'reference'),
    note: text(form, 'note'),
  });
  if (!parsed.success) return invalid(parsed.error);
  return send('/loading-payments', parsed.data, 'Payment recorded.', [
    `/admin/loading-agents/${agentId}`,
    '/admin/loading-agents',
  ]);
}

export async function cancelPaymentAction(
  id: string,
  agentId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = cancelLoadingPaymentSchema.safeParse({ reason: text(form, 'reason') });
  if (!parsed.success) return invalid(parsed.error);
  return send(`/loading-payments/${id}/cancel`, parsed.data, 'Payment cancelled.', [
    `/admin/loading-agents/${agentId}`,
    '/admin/loading-agents',
  ]);
}

export async function billingCycleAction(
  agentId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const cycle = text(form, 'billingCycle') as BillingCycle;
  if (!BILLING_CYCLES.includes(cycle)) return { error: 'Choose weekly or monthly.' };
  try {
    await adminSend(`/loading-agents/${agentId}`, 'PUT', { billingCycle: cycle });
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/loading-agents/${agentId}`);
  return { success: 'Billing cycle saved.' };
}
