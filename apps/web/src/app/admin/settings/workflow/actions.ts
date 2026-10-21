'use server';

import { workflowRuleInputSchema, workflowStepInputSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { checkbox, errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

function invalid(fieldErrors: Record<string, string>): FormState {
  return { error: 'Please correct the highlighted fields.', fieldErrors };
}

export async function saveWorkflowRuleAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = workflowRuleInputSchema.safeParse({
    name: text(form, 'name'),
    toStatus: text(form, 'toStatus'),
    appliesTo: text(form, 'appliesTo') || 'ANY',
    when: text(form, 'when'),
    require: text(form, 'require'),
    message: text(form, 'message'),
    checklist: text(form, 'checklist')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
    roleIds: form.getAll('roleIds').map(String),
    isActive: id ? checkbox(form, 'isActive') : true,
  });
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error));
  try {
    if (id) await adminSend(`/workflow/rules/${id}`, 'PUT', parsed.data);
    else await adminSend('/workflow/rules', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/settings/workflow');
  return { success: id ? 'Saved.' : 'Rule added.' };
}

export async function saveWorkflowStepAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = workflowStepInputSchema.safeParse({
    status: text(form, 'status'),
    name: text(form, 'name'),
    sortOrder: text(form, 'sortOrder') || '100',
    isActive: id ? checkbox(form, 'isActive') : true,
  });
  if (!parsed.success) return invalid(zodFieldErrors(parsed.error));
  try {
    if (id) await adminSend(`/workflow/steps/${id}`, 'PUT', parsed.data);
    else await adminSend('/workflow/steps', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/settings/workflow');
  return { success: id ? 'Saved.' : 'Step added.' };
}
