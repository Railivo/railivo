'use server';

import {
  branchInputSchema,
  chargeTypeInputSchema,
  companyProfileSchema,
  modeSettingInputSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { checkbox, errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

function invalid(fieldErrors: Record<string, string>): FormState {
  return { error: 'Please correct the highlighted fields.', fieldErrors };
}

/** "5" or "2.5" (%) → basis points. */
function readPercent(value: string): number | null {
  const cleaned = value.replace(/[%\s]/g, '');
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

export async function saveCompanyAction(_prev: FormState, form: FormData): Promise<FormState> {
  const threshold = readRupees(text(form, 'ewayBillThreshold'));
  if (threshold.error) return invalid({ ewayBillThresholdPaise: threshold.error });

  const parsed = companyProfileSchema.safeParse({
    legalName: text(form, 'legalName'),
    brandName: text(form, 'brandName'),
    tagline: text(form, 'tagline'),
    tenantCode: text(form, 'tenantCode'),
    pan: text(form, 'pan'),
    phone: text(form, 'phone'),
    email: text(form, 'email'),
    website: text(form, 'website'),
    bankName: text(form, 'bankName'),
    bankAccountNumber: text(form, 'bankAccountNumber').replace(/\s/g, ''),
    bankIfsc: text(form, 'bankIfsc'),
    upiId: text(form, 'upiId'),
    jurisdictionCity: text(form, 'jurisdictionCity'),
    terms: String(form.get('terms') ?? '').trim(),
    numberTemplate: text(form, 'numberTemplate'),
    sequencePadding: text(form, 'sequencePadding'),
    printCopies: text(form, 'printCopies')
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean),
    loadingChargeTypes: text(form, 'loadingChargeTypes')
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean),
    ewayBillThresholdPaise: threshold.paise ?? 0,
    roundOffTotals: checkbox(form, 'roundOffTotals'),
    floorDiscountPercent: text(form, 'floorDiscountPercent'),
    hideAmountsOnCopies: form
      .getAll('hideAmountsOnCopies')
      .filter((v): v is string => typeof v === 'string'),
  });
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error));

  try {
    await adminSend('/settings/company', 'PUT', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin', 'layout');
  return { success: 'Company settings saved.' };
}

export async function saveBranchAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = branchInputSchema.safeParse({
    code: text(form, 'code'),
    name: text(form, 'name'),
    address: text(form, 'address'),
    city: text(form, 'city'),
    stateCode: text(form, 'stateCode'),
    gstin: text(form, 'gstin'),
    phone: text(form, 'phone'),
    isActive: checkbox(form, 'isActive'),
  });
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error));
  try {
    if (id) await adminSend(`/branches/${id}`, 'PUT', parsed.data);
    else await adminSend('/branches', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect('/admin/settings/branches');
}

export async function saveModeAction(
  mode: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const gstRateBps = readPercent(text(form, 'gstRate'));
  if (gstRateBps === null) return invalid({ gstRateBps: 'Enter a GST rate in %, e.g. 5 or 12' });
  const parsed = modeSettingInputSchema.safeParse({
    mode,
    enabled: checkbox(form, 'enabled'),
    code: text(form, 'code'),
    gstRateBps,
    vehicleLabel: text(form, 'vehicleLabel'),
    sacCode: text(form, 'sacCode'),
  });
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error));
  try {
    await adminSend('/settings/modes', 'PUT', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  return { success: 'Saved.' };
}

export async function saveChargeTypeAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const amount = readRupees(text(form, 'defaultAmount'));
  if (amount.error) return invalid({ defaultAmountPaise: amount.error });
  const min = readRupees(text(form, 'minAmount'));
  const max = readRupees(text(form, 'maxAmount'));
  if (min.error || max.error) {
    return invalid({ maxAmountPaise: min.error ?? max.error ?? 'Check the amounts' });
  }
  const parsed = chargeTypeInputSchema.safeParse({
    name: text(form, 'name'),
    defaultAmountPaise: amount.paise,
    sortOrder: text(form, 'sortOrder') || '100',
    isActive: id ? checkbox(form, 'isActive') : true,
    formula: text(form, 'formula'),
    autoApply: checkbox(form, 'autoApply'),
    applyWhen: text(form, 'applyWhen'),
    minAmountPaise: min.paise,
    maxAmountPaise: max.paise,
    allowOverride: checkbox(form, 'allowOverride'),
  });
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error));
  try {
    if (id) await adminSend(`/settings/charge-types/${id}`, 'PUT', parsed.data);
    else await adminSend('/settings/charge-types', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/settings/charges');
  return { success: id ? 'Saved.' : 'Charge type added.' };
}
