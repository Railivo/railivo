'use server';

import { BILTY_FORM_FIELDS, formLayoutsSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import {
  checkbox,
  errorState,
  type FormState,
  orderNumber,
  text,
  zodFieldErrors,
} from '@/lib/forms';

export async function saveFormLayoutsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const sections = form
    .getAll('section')
    .map(String)
    .map((key, i) => ({
      key,
      label: text(form, `sectionLabel:${key}`),
      order: orderNumber(text(form, `sectionOrder:${key}`), i + 1),
      i,
    }))
    .sort((a, b) => a.order - b.order || a.i - b.i)
    .map(({ key, label }) => ({ key, label }));
  const fields = BILTY_FORM_FIELDS.map((d) => ({
    key: d.key,
    label: text(form, `label:${d.key}`),
    hidden: checkbox(form, `hidden:${d.key}`),
    required: checkbox(form, `required:${d.key}`),
  })).filter((f) => f.label || f.hidden || f.required);
  const defaults: Record<string, string> = {};
  for (const k of ['mode', 'paymentType', 'deliveryType', 'riskType']) {
    const v = text(form, `default:${k}`);
    if (v) defaults[k] = v;
  }
  const parsed = formLayoutsSchema.safeParse({ bilty: { sections, fields, defaults } });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return { error: Object.values(fieldErrors)[0] ?? 'Please check the layout.', fieldErrors };
  }
  try {
    await adminSend('/settings/form-layouts', 'PUT', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/settings/forms');
  return { success: 'Saved. The bilty form uses this layout from now on.' };
}

/** Back to Railivo's standard bilty form. */
export async function resetFormLayoutsAction(): Promise<FormState> {
  try {
    await adminSend('/settings/form-layouts', 'PUT', {});
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/settings/forms');
  // A fresh form, so the fields show the standard values again.
  redirect(`/admin/settings/forms?reset=${Date.now()}`);
}
