'use server';

import { customFieldInputSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { checkbox, errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

export async function saveCustomFieldAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const entity = text(form, 'entity');
  const parsed = customFieldInputSchema.safeParse({
    entity,
    key: text(form, 'key'),
    label: text(form, 'label'),
    type: text(form, 'type'),
    options: text(form, 'options')
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean),
    required: checkbox(form, 'required'),
    helpText: text(form, 'helpText'),
    defaultValue: text(form, 'defaultValue'),
    showWhen: text(form, 'showWhen'),
    requiredWhen: text(form, 'requiredWhen'),
    formula: text(form, 'formula'),
    formulaFormat: text(form, 'formulaFormat') || 'NUMBER',
    showOnForm: checkbox(form, 'showOnForm'),
    showOnDetail: checkbox(form, 'showOnDetail'),
    showOnPrint: checkbox(form, 'showOnPrint'),
    showOnReport: checkbox(form, 'showOnReport'),
    isActive: checkbox(form, 'isActive'),
    sortOrder: Number(text(form, 'sortOrder') || 0),
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  try {
    await adminSend(
      id ? `/custom-fields/${id}` : '/custom-fields',
      id ? 'PUT' : 'POST',
      parsed.data,
    );
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin', 'layout');
  redirect(`/admin/settings/fields?entity=${parsed.data.entity}`);
}

export async function deleteCustomFieldAction(
  id: string,
  entity: string,
  _prev: FormState,
): Promise<FormState> {
  try {
    await adminSend(`/custom-fields/${id}`, 'DELETE');
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin', 'layout');
  redirect(`/admin/settings/fields?entity=${entity}`);
}
