'use server';

import { loadingChargeInputSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

/** A loading agent enters what their hub work cost; the office approves it. */
export async function agentChargeAction(
  agentId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const amount = readRupees(text(form, 'amount'));
  if (amount.error || !amount.paise) {
    return { fieldErrors: { amountPaise: amount.error ?? 'Enter the amount' } };
  }
  const [kind, id] = text(form, 'for').split(':');
  const parsed = loadingChargeInputSchema.safeParse({
    agentId,
    loadId: kind === 'load' ? id : undefined,
    dispatchId: kind === 'dispatch' ? id : undefined,
    type: text(form, 'type'),
    amountPaise: amount.paise,
    chargedOn: text(form, 'chargedOn'),
    note: text(form, 'note'),
  });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend('/agent/loading-charges', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/agent/charges');
  return { success: 'Sent to the office for approval.' };
}
