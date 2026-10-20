'use server';

import { type ShareKind, type ShareLinkDto, shareLinkInputSchema } from '@railivo/shared';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { adminSend } from '@/lib/admin';
import { errorState } from '@/lib/forms';

/** The site's own address, for links that leave Railivo. */
async function origin() {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

export async function createShareLinkAction(
  kind: ShareKind,
  id: string,
  days: number,
  revalidate: string,
): Promise<{ url?: string; expiresAt?: string; error?: string }> {
  const parsed = shareLinkInputSchema.safeParse({ kind, id, days });
  if (!parsed.success) return { error: 'Choose how long the link should work.' };
  try {
    const link = await adminSend<ShareLinkDto>('/share-links', 'POST', parsed.data);
    revalidatePath(revalidate);
    return { url: `${await origin()}/s/${link.token}`, expiresAt: link.expiresAt };
  } catch (error) {
    return { error: errorState(error).error ?? 'The link could not be made.' };
  }
}

export async function revokeShareLinkAction(
  id: string,
  revalidate: string,
): Promise<{ error?: string }> {
  try {
    await adminSend(`/share-links/${id}/revoke`, 'POST');
  } catch (error) {
    return { error: errorState(error).error ?? 'The link could not be withdrawn.' };
  }
  revalidatePath(revalidate);
  return {};
}
