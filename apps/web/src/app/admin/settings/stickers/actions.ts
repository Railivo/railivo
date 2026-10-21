'use server';

import { type StickerSettings, stickerSettingsSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { ApiError } from '@/lib/api';

export async function saveStickersAction(
  settings: StickerSettings,
): Promise<{ error?: string; success?: string }> {
  const parsed = stickerSettingsSchema.safeParse(settings);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Please check the layouts' };
  }
  try {
    await adminSend('/settings/stickers', 'PUT', parsed.data);
  } catch (error) {
    if (error instanceof ApiError) return { error: error.message };
    throw error;
  }
  revalidatePath('/admin/settings/stickers');
  return { success: 'Saved. Stickers print with these layouts from now on.' };
}
