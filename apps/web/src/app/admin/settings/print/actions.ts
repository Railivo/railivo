'use server';

import {
  BILTY_PRINT_LABELS,
  BILTY_PRINT_OPTIONS,
  MANIFEST_DETAILS,
  printLayoutsSchema,
} from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import {
  checkbox,
  errorState,
  type FormState,
  orderNumber,
  text,
  zodFieldErrors,
} from '@/lib/forms';

/** Keys in the order typed (then as listed), each with whether it is shown. */
function ordered(form: FormData, listName: string, prefix: string) {
  return form
    .getAll(listName)
    .map(String)
    .map((key, i) => ({
      key,
      show: checkbox(form, `${prefix}Show:${key}`),
      label: text(form, `${prefix}Label:${key}`),
      order: orderNumber(text(form, `${prefix}Order:${key}`), i + 1),
      i,
    }))
    .sort((a, b) => a.order - b.order || a.i - b.i);
}

export async function savePrintLayoutsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const signatures = text(form, 'mSignatures')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const parsed = printLayoutsSchema.safeParse({
    bilty: {
      sections: ordered(form, 'bSection', 'b').map(({ key, show }) => ({ key, show })),
      labels: Object.fromEntries(
        Object.keys(BILTY_PRINT_LABELS).map((k) => [k, text(form, `bText:${k}`)]),
      ),
      hide: Object.keys(BILTY_PRINT_OPTIONS).filter((k) => !checkbox(form, `bOpt:${k}`)),
      note: text(form, 'bNote'),
      fontSize: text(form, 'bFont') || 'normal',
      copiesPerPage: text(form, 'bPerPage') === '2' ? 2 : 1,
    },
    manifest: {
      title: text(form, 'mTitle'),
      columns: ordered(form, 'mColumn', 'm').map(({ key, show, label }) => ({ key, show, label })),
      hide: Object.keys(MANIFEST_DETAILS).filter((k) => !checkbox(form, `mOpt:${k}`)),
      signatures,
      note: text(form, 'mNote'),
      fontSize: text(form, 'mFont') || 'normal',
    },
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return { error: Object.values(fieldErrors)[0] ?? 'Please check the layout.', fieldErrors };
  }
  try {
    await adminSend('/settings/print-layouts', 'PUT', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/settings/print');
  return { success: 'Saved. New prints use this design.' };
}

/** Back to Railivo's standard bilty and manifest prints. */
export async function resetPrintLayoutsAction(): Promise<FormState> {
  try {
    await adminSend('/settings/print-layouts', 'PUT', {});
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/settings/print');
  // A fresh form, so the fields show the standard values again.
  redirect(`/admin/settings/print?reset=${Date.now()}`);
}
