'use server';

import { passwordResetSchema, userCreateSchema, userUpdateSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { checkbox, errorState, type FormState, readGrid, text, zodFieldErrors } from '@/lib/forms';

export async function saveUserAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const superAdmin = checkbox(form, 'superAdmin');
  const fields = {
    name: text(form, 'name'),
    email: text(form, 'email'),
    phone: text(form, 'phone'),
    superAdmin,
    accessRoleId: superAdmin ? null : text(form, 'accessRoleId'),
    agentId: text(form, 'agentId'),
    branchIds: form.getAll('branchId').map(String),
    permissionOverrides: readGrid(form, 'override'),
  };
  const parsed = id
    ? userUpdateSchema.safeParse({ ...fields, isActive: checkbox(form, 'isActive') })
    : userCreateSchema.safeParse({ ...fields, password: String(form.get('password') ?? '') });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  try {
    if (id) await adminSend(`/users/${id}`, 'PUT', parsed.data);
    else await adminSend('/users', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect('/admin/settings/users');
}

export async function resetPasswordAction(
  id: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = passwordResetSchema.safeParse({ password: String(form.get('password') ?? '') });
  if (!parsed.success) return { fieldErrors: zodFieldErrors(parsed.error) };
  try {
    await adminSend(`/users/${id}/reset-password`, 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  return {
    success:
      'Password reset. They have been logged out and must set their own password at next login.',
  };
}

/** For someone who lost their phone and recovery codes; they set it up again at next sign-in. */
export async function resetTwoStepAction(id: string): Promise<FormState> {
  try {
    await adminSend(`/users/${id}/two-step/reset`, 'POST');
  } catch (error) {
    return errorState(error);
  }
  revalidatePath(`/admin/settings/users/${id}`);
  return {
    success:
      'Two-step sign-in reset. They have been signed out and set it up again at next sign-in.',
  };
}

/** Whether admin staff must use two-step sign-in. */
export async function saveSecurityAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    await adminSend('/settings/security', 'PUT', {
      twoStepRequired: checkbox(form, 'twoStepRequired'),
    });
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/settings/users');
  return { success: 'Saved. Staff are asked at their next sign-in, or within 15 minutes.' };
}
