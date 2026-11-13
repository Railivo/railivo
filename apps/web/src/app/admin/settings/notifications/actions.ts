'use server';

import {
  DEFAULT_NOTIFICATION_TEMPLATES,
  NOTIFICATION_EVENTS,
  NOTIFICATION_LANGUAGES,
  notificationSettingsSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { adminSend } from '@/lib/admin';
import { checkbox, errorState, type FormState, text, zodFieldErrors } from '@/lib/forms';

export async function saveNotificationsAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const events: Record<string, { consignor: boolean; consignee: boolean }> = {};
  const templates: Record<string, Record<string, string>> = {};
  for (const e of NOTIFICATION_EVENTS) {
    events[e] = {
      consignor: checkbox(form, `${e}:consignor`),
      consignee: checkbox(form, `${e}:consignee`),
    };
    templates[e] = {};
    for (const l of NOTIFICATION_LANGUAGES) {
      // Railivo's own wording is kept as "not changed", so improvements to it still apply.
      const body = text(form, `${e}:${l}`);
      if (body && body !== DEFAULT_NOTIFICATION_TEMPLATES[e][l]) templates[e][l] = body;
    }
  }
  const parsed = notificationSettingsSchema.safeParse({
    enabled: checkbox(form, 'enabled'),
    deliveryOtp: checkbox(form, 'deliveryOtp'),
    language: text(form, 'language') || 'en',
    staffDigest: {
      enabled: checkbox(form, 'staffDigest'),
      hour: text(form, 'staffDigestHour') || '9',
    },
    events,
    templates,
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return {
      error: Object.values(fieldErrors)[0] ?? 'Please check the messages.',
      fieldErrors,
    };
  }
  try {
    await adminSend('/settings/notifications', 'PUT', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/settings/notifications');
  return { success: 'Saved.' };
}
