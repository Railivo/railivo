'use server';

import { type SavedReportDto, savedReportInputSchema } from '@railivo/shared';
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

const FILTERS = ['branchId', 'mode', 'stationId', 'partyId', 'agentId', 'groupBy', 'side'];

/** Saves a report's filters and layout (new, or changes to `id`), then opens it. */
export async function saveReportAction(
  id: string | null,
  reportKey: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  // Columns: the ticked ones, by the order typed (then as listed), with any new heading.
  const keys = form.getAll('columnKey').map(String);
  const columns = keys
    .map((key, i) => ({
      key,
      label: text(form, `label:${key}`),
      shown: checkbox(form, `show:${key}`),
      order: orderNumber(text(form, `order:${key}`), i + 1),
      i,
    }))
    .filter((c) => c.shown)
    .sort((a, b) => a.order - b.order || a.i - b.i)
    .map(({ key, label }) => ({ key, label }));
  if (keys.length && !columns.length) return { error: 'Tick at least one column to show.' };
  // Every column ticked, in the report's own order and names: nothing to keep.
  const unchanged =
    columns.length === keys.length && columns.every((c, i) => c.key === keys[i] && !c.label);

  const filters: Record<string, string> = { period: text(form, 'period') || 'this_month' };
  for (const k of ['from', 'to', ...FILTERS]) {
    const v = text(form, k);
    if (v) filters[k] = v;
  }
  const parsed = savedReportInputSchema.safeParse({
    name: text(form, 'name'),
    reportKey,
    description: text(form, 'description'),
    filters,
    layout: {
      columns: unchanged ? [] : columns,
      where: text(form, 'where'),
      groupBy: text(form, 'groupByColumn'),
      groupDate: text(form, 'groupDate') || 'day',
      sortBy: text(form, 'sortBy'),
      sortDir: text(form, 'sortDir') || 'asc',
    },
    isShared: checkbox(form, 'isShared'),
  });
  if (!parsed.success) {
    const fieldErrors = zodFieldErrors(parsed.error);
    return {
      error: Object.values(fieldErrors)[0] ?? 'Please check the report settings.',
      fieldErrors,
    };
  }
  let saved: SavedReportDto;
  try {
    saved = id
      ? await adminSend<SavedReportDto>(`/saved-reports/${id}`, 'PUT', parsed.data)
      : await adminSend<SavedReportDto>('/saved-reports', 'POST', parsed.data);
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/reports');
  redirect(`/admin/reports/saved/${saved.id}`);
}

export async function deleteReportAction(id: string): Promise<FormState> {
  try {
    await adminSend(`/saved-reports/${id}`, 'DELETE');
  } catch (error) {
    return errorState(error);
  }
  revalidatePath('/admin/reports');
  redirect('/admin/reports');
}
