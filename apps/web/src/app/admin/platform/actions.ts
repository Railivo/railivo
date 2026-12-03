'use server';

import {
  customDomainSchema,
  PLAN_FEATURES,
  planInputSchema,
  tenantPlanSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { checkbox, errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

const FIX = 'Please correct the highlighted fields.';

/** Puts a company on a plan, with its status (decision 0072). */
export async function setTenantPlanAction(
  tenantId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = tenantPlanSchema.safeParse({
    planCode: text(form, 'planCode'),
    status: text(form, 'status'),
    trialEndsAt: text(form, 'trialEndsAt'),
  });
  if (!parsed.success) return { error: FIX, fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend(`/platform/tenants/${tenantId}/plan`, 'PUT', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/platform');
  return { success: 'Saved.' };
}

const count = (v: string) => (v.trim() === '' ? null : Number(v));

/** Adds a plan or changes one, by its code. */
export async function savePlanAction(_prev: FormState, form: FormData): Promise<FormState> {
  const fee = readRupees(text(form, 'monthlyFee'));
  const extra = readRupees(text(form, 'extraBilty'));
  if (fee.error || extra.error) {
    return {
      error: FIX,
      fieldErrors: {
        ...(fee.error ? { monthlyFeePaise: fee.error } : {}),
        ...(extra.error ? { extraBiltyPaise: extra.error } : {}),
      },
    };
  }
  const parsed = planInputSchema.safeParse({
    code: text(form, 'code'),
    name: text(form, 'name'),
    description: text(form, 'description'),
    monthlyFeePaise: fee.paise ?? 0,
    includedBilties: Number(text(form, 'includedBilties') || 0),
    extraBiltyPaise: extra.paise ?? 0,
    maxBranches: count(text(form, 'maxBranches')),
    maxUsers: count(text(form, 'maxUsers')),
    features: PLAN_FEATURES.filter((f) => checkbox(form, `feature_${f}`)),
    isActive: checkbox(form, 'isActive'),
    sortOrder: Number(text(form, 'sortOrder') || 0),
  });
  if (!parsed.success) return { error: FIX, fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend('/platform/plans', 'PUT', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/platform/plans');
  return { success: 'Plan saved.' };
}

/** Sets or clears a company's own web address (decision 0076). */
export async function setDomainAction(
  tenantId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = customDomainSchema.safeParse({ customDomain: text(form, 'customDomain') });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? FIX,
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  try {
    await adminSend(`/platform/tenants/${tenantId}/domain`, 'PUT', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/platform');
  return { success: 'Saved.' };
}
