'use server';

import { DOCUMENT_MAX_BYTES, documentMetaSchema, documentRemoveSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend, adminUpload } from '@/lib/admin';
import { ApiError } from '@/lib/api';

function message(error: unknown) {
  if (error instanceof ApiError) return error.message;
  throw error;
}

/** Adds a KYC or other document to a customer, agent or leaseholder. */
export async function uploadDocumentAction(
  revalidate: string,
  _prev: { error?: string; success?: string },
  form: FormData,
): Promise<{ error?: string; success?: string }> {
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose a file' };
  if (file.size > DOCUMENT_MAX_BYTES) return { error: 'A document can be up to 10 MB' };
  const meta = documentMetaSchema.safeParse({
    ownerType: form.get('ownerType'),
    ownerId: form.get('ownerId'),
    kind: form.get('kind'),
    number: form.get('number'),
    note: form.get('note'),
  });
  if (!meta.success) return { error: 'Choose what the document is' };
  const body = new FormData();
  body.set('file', file, file.name);
  for (const [k, v] of Object.entries(meta.data)) if (v) body.set(k, String(v));
  try {
    await adminUpload('/documents', body);
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath(revalidate);
  return { success: 'Document added.' };
}

export async function removeDocumentAction(
  id: string,
  reason: string,
  revalidate: string,
): Promise<{ error?: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: 'Not found' };
  const parsed = documentRemoveSchema.safeParse({ reason });
  if (!parsed.success) return { error: 'Give a reason' };
  try {
    await adminSend(`/documents/${id}/remove`, 'POST', parsed.data);
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath(revalidate);
  return {};
}
