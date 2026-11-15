'use server';

import { portalBulkBookingSchema } from '@railivo/shared';
import { redirect } from 'next/navigation';
import { adminSend } from '@/lib/admin';
import { errorState } from '@/lib/forms';

/** Sends the checked rows; the API checks them again and makes one request each. */
export async function portalBulkAction(rows: unknown[]): Promise<{ error?: string }> {
  const parsed = portalBulkBookingSchema.safeParse({ rows });
  if (!parsed.success) return { error: 'Some rows could not be read. Choose the file again.' };
  try {
    await adminSend('/portal/requests/bulk', 'POST', parsed.data);
  } catch (error) {
    return { error: errorState(error).error };
  }
  redirect('/portal/requests');
}
