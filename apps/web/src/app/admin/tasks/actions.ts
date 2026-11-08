'use server';

import { taskInputSchema, taskRuleInputSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { readRupees } from '@/lib/amounts';
import { checkbox, errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

/** "role:<id>" or "user:<id>" from a person-or-role picker. */
function pick(form: FormData, name: string) {
  const v = text(form, name);
  return {
    roleId: v.startsWith('role:') ? v.slice(5) : null,
    userId: v.startsWith('user:') ? v.slice(5) : null,
  };
}

/** "role:<id>" or "user:<id>" from the assignee picker. */
function assignee(form: FormData) {
  const v = text(form, 'assignee');
  return {
    assigneeRoleId: v.startsWith('role:') ? v.slice(5) : null,
    assigneeUserId: v.startsWith('user:') ? v.slice(5) : null,
  };
}

/** A date-time typed in India ("2026-10-20T18:00") as an ISO timestamp. */
function indiaDateTime(value: string) {
  return value ? new Date(`${value}:00+05:30`).toISOString() : '';
}

export async function createTaskAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = taskInputSchema.safeParse({
    title: text(form, 'title'),
    notes: text(form, 'notes'),
    ...assignee(form),
    dueAt: indiaDateTime(text(form, 'dueAt')),
    priority: text(form, 'priority') || 'NORMAL',
    repeat: text(form, 'repeat') || 'NONE',
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  try {
    await adminSend('/office-tasks', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/tasks');
  return { success: 'Task added.' };
}

export async function taskStepAction(id: string, step: 'done' | 'cancel'): Promise<FormState> {
  try {
    await adminSend(`/office-tasks/${id}/${step}`, 'POST');
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/tasks');
  revalidatePath('/admin');
  return { success: step === 'done' ? 'Done.' : 'Cancelled.' };
}

export async function saveRuleAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const amount = readRupees(text(form, 'minAmount'));
  if (amount.error) return { fieldErrors: { 'conditions.minAmountPaise': amount.error } };
  const hours = (name: string) => {
    const n = Number(text(form, name) || 0);
    return Number.isFinite(n) ? Math.round(n) : Number.NaN;
  };
  const parsed = taskRuleInputSchema.safeParse({
    name: text(form, 'name'),
    enabled: checkbox(form, 'enabled'),
    trigger: text(form, 'trigger'),
    conditions: {
      minAgeHours: hours('minAgeHours'),
      branchIds: form.getAll('branchId').map(String),
      modes: form.getAll('mode').map(String),
      paymentTypes: form.getAll('paymentType').map(String),
      minAmountPaise: amount.paise ?? 0,
    },
    ...assignee(form),
    dueInHours: hours('dueInHours'),
    priority: text(form, 'priority') || 'NORMAL',
    titleTemplate: text(form, 'titleTemplate'),
    escalateAfterHours: text(form, 'escalateAfterHours'),
    escalateToRoleId: pick(form, 'escalateTo').roleId,
    escalateToUserId: pick(form, 'escalateTo').userId,
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  try {
    if (id) await adminSend(`/task-rules/${id}`, 'PUT', parsed.data);
    else await adminSend('/task-rules', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect('/admin/tasks/rules');
}

export async function deleteRuleAction(id: string): Promise<FormState> {
  try {
    await adminSend(`/task-rules/${id}`, 'DELETE');
  } catch (error) {
    return errorState(error);
  }
  redirect('/admin/tasks/rules');
}
