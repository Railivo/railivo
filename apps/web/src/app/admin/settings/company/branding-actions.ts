'use server';

import { LOGO_KINDS, LOGO_MAX_BYTES, type LogoKind } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend, adminUpload } from '@/lib/admin';
import { ApiError } from '@/lib/api';

function message(error: unknown) {
  if (error instanceof ApiError) return error.message;
  throw error;
}

/** Uploads the logo or letterhead image used on printed documents. */
export async function uploadBrandingAction(
  kind: LogoKind,
  form: FormData,
): Promise<{ error?: string }> {
  if (!LOGO_KINDS.includes(kind)) return { error: 'Not found' };
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose an image' };
  if (file.size > LOGO_MAX_BYTES) return { error: 'The image can be up to 3 MB' };
  const body = new FormData();
  body.set('file', file, file.name || `${kind}.png`);
  try {
    await adminUpload(`/settings/${kind}/upload`, body);
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath('/admin/settings/company');
  return {};
}

/** Stops printing the logo or letterhead; the file is kept. */
export async function clearBrandingAction(kind: LogoKind): Promise<{ error?: string }> {
  if (!LOGO_KINDS.includes(kind)) return { error: 'Not found' };
  try {
    await adminSend(`/settings/${kind}/remove`, 'POST');
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath('/admin/settings/company');
  return {};
}
