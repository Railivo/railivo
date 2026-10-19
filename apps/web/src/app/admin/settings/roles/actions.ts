'use server';

import { accessRoleInputSchema } from '@railivo/shared';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { errorState, type FormState, readGrid, text, zodFieldErrors } from '@/lib/forms';

export async function saveRoleAction(
  id: string | null,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = accessRoleInputSchema.safeParse({
    name: text(form, 'name'),
    description: text(form, 'description'),
    kind: text(form, 'kind'),
    permissions: readGrid(form),
  });
  if (!parsed.success) {
    return {
      error: 'Please correct the highlighted fields.',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  }
  try {
    if (id) await adminSend(`/roles/${id}`, 'PUT', parsed.data);
    else await adminSend('/roles', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  redirect('/admin/settings/roles');
}

export async function deleteRoleAction(id: string): Promise<FormState> {
  try {
    await adminSend(`/roles/${id}`, 'DELETE');
  } catch (error) {
    return errorState(error);
  }
  redirect('/admin/settings/roles');
}
