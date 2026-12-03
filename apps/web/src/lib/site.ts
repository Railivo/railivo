import 'server-only';
import type { BrandDto, SiteDto } from '@railivo/shared';
import { headers } from 'next/headers';
import { cache } from 'react';
import { apiFetch } from './api';
import { config } from './config';

/**
 * The company this web address belongs to (decision 0076): a company with its own domain gets
 * its own sign-in, tracking and booking, with its brand. Any other address is this site's company,
 * with Railivo's brand.
 */
export const currentSite = cache(async (): Promise<{ slug: string; brand: BrandDto | null }> => {
  const h = await headers();
  const host = (h.get('x-forwarded-host') ?? h.get('host') ?? '').split(',')[0]?.trim() ?? '';
  const site = host
    ? await apiFetch<SiteDto | null>(`/public/site?host=${encodeURIComponent(host)}`).catch(
        () => null,
      )
    : null;
  return { slug: site?.slug ?? config.tenantSlug, brand: site?.brand ?? null };
});
