'use server';

import {
  type RateImportPreview,
  rateImportSchema,
  rateInputSchema,
  rupeesToPaise,
} from '@railivo/shared';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { checkbox, errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

/** Reads a rupee field into paise. Empty → null when optional. */
function rupeesField(
  form: FormData,
  name: string,
  fieldErrors: Record<string, string>,
  errorKey: string,
): number | null {
  const value = text(form, name).replace(/[₹,\s]/g, '');
  if (!value) return null;
  try {
    return rupeesToPaise(value);
  } catch {
    fieldErrors[errorKey] = 'Enter an amount in rupees, e.g. 17 or 17.50';
    return null;
  }
}

export async function saveRateAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const fieldErrors: Record<string, string> = {};
  const ratePerKgPaise = rupeesField(form, 'ratePerKg', fieldErrors, 'ratePerKgPaise');
  const minChargePaise = rupeesField(form, 'minCharge', fieldErrors, 'minChargePaise');
  const costPerKgPaise = rupeesField(form, 'costPerKg', fieldErrors, 'costPerKgPaise');
  if (ratePerKgPaise === null && !fieldErrors.ratePerKgPaise) {
    fieldErrors.ratePerKgPaise = 'Rate per kg is required';
  }

  const parsed = rateInputSchema.safeParse({
    originStationId: text(form, 'originStationId'),
    destinationStationId: text(form, 'destinationStationId'),
    ratePerKgPaise,
    minChargePaise,
    costPerKgPaise,
    isActive: checkbox(form, 'isActive'),
  });
  if (!parsed.success || Object.keys(fieldErrors).length > 0) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: { ...(parsed.success ? {} : zodFieldErrors(parsed.error)), ...fieldErrors },
    };
  }

  try {
    if (id) await adminSend(`/rates/${id}`, 'PUT', parsed.data);
    else await adminSend('/rates', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect('/admin/rates');
}

export interface ImportState extends FormState {
  text?: string;
  preview?: RateImportPreview;
  applied?: RateImportPreview;
}

/** "Preview" shows what would change; "Import" applies it. Same pasted text either way. */
export async function rateImportAction(_prev: ImportState, form: FormData): Promise<ImportState> {
  const parsed = rateImportSchema.safeParse({ text: String(form.get('text') ?? '') });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const intent = form.get('intent') === 'apply' ? 'apply' : 'preview';

  try {
    if (intent === 'apply') {
      const applied = await adminSend<RateImportPreview>('/rates/import', 'POST', parsed.data);
      return { text: '', applied };
    }
    const preview = await adminSend<RateImportPreview>(
      '/rates/import/preview',
      'POST',
      parsed.data,
    );
    return { text: parsed.data.text, preview };
  } catch (error) {
    return { ...errorState(error), text: parsed.data.text };
  }
}
