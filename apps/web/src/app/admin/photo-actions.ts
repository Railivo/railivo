'use server';

import { type PhotoDto, photoMetaSchema, photoRemoveSchema } from '@railivo/shared';
import { adminSend, adminUpload } from '@/lib/admin';
import { ApiError } from '@/lib/api';

const UUID = /^[0-9a-f-]{36}$/i;

function message(error: unknown) {
  if (error instanceof ApiError) return error.message;
  // Next.js redirects (e.g. the session ended) must carry on.
  throw error;
}

/** Adds one photo to a bilty or a load. The browser sends them one after another. */
export async function uploadPhotoAction(
  target: { kind: 'bilty' | 'load' | 'claim'; id: string },
  form: FormData,
): Promise<{ error?: string; photo?: PhotoDto }> {
  if (!UUID.test(target.id)) return { error: 'Not found' };
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose a photo' };
  const meta = photoMetaSchema.safeParse({
    category: form.get('category'),
    caption: form.get('caption'),
    width: form.get('width'),
    height: form.get('height'),
  });
  if (!meta.success) return { error: 'Choose what the photo shows' };
  const body = new FormData();
  body.set('file', file, file.name || 'photo.jpg');
  body.set('category', meta.data.category);
  if (meta.data.caption) body.set('caption', meta.data.caption);
  if (meta.data.width) body.set('width', String(meta.data.width));
  if (meta.data.height) body.set('height', String(meta.data.height));
  const path = {
    bilty: `/bilties/${target.id}/photos`,
    load: `/loads/${target.id}/photos`,
    claim: `/claims/${target.id}/photos`,
  }[target.kind];
  try {
    return { photo: await adminUpload<PhotoDto>(path, body) };
  } catch (error) {
    return { error: message(error) };
  }
}

export async function removePhotoAction(id: string, reason: string): Promise<{ error?: string }> {
  if (!UUID.test(id)) return { error: 'Not found' };
  const parsed = photoRemoveSchema.safeParse({ reason });
  if (!parsed.success) return { error: 'Give a reason' };
  try {
    await adminSend(`/photos/${id}/remove`, 'POST', parsed.data);
    return {};
  } catch (error) {
    return { error: message(error) };
  }
}
