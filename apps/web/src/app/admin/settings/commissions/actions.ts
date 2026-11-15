'use server';

import { commissionRuleInputSchema } from '@railivo/shared';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { checkbox, errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

const FIX = 'Please correct the highlighted fields.';

/** "2" or "2.5" (%) → hundredths of a percent; an amount in rupees → paise. */
function readRate(basis: string, typed: string): { value: number | null; error?: string } {
  if (basis === 'PERCENT_OF_FREIGHT') {
    const cleaned = typed.replace(/[%\s]/g, '');
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(cleaned)) {
      return { value: null, error: 'Enter a percent, e.g. 2 or 2.5' };
    }
    const [whole = '0', part = ''] = cleaned.split('.');
    return { value: Number(whole) * 100 + Number(part.padEnd(2, '0')) };
  }
  const rupees = readRupees(typed);
  if (rupees.error || rupees.paise === null) {
    return { value: null, error: rupees.error ?? 'Enter the amount in rupees' };
  }
  return { value: rupees.paise };
}

export async function saveCommissionRuleAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const basis = text(form, 'basis');
  const rate = readRate(basis, text(form, 'rate'));
  if (rate.error) return { error: FIX, fieldErrors: { value: rate.error } };
  const parsed = commissionRuleInputSchema.safeParse({
    name: text(form, 'name'),
    earner: text(form, 'earner'),
    earnerId: text(form, 'earnerId'),
    partyId: text(form, 'partyId'),
    basis,
    value: rate.value,
    isActive: checkbox(form, 'isActive'),
  });
  if (!parsed.success) return { error: FIX, fieldErrors: zodFieldErrors(parsed.error) };
  try {
    if (id) await adminSend(`/commission-rules/${id}`, 'PUT', parsed.data);
    else await adminSend('/commission-rules', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect('/admin/settings/commissions');
}
