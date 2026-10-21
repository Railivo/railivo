import type {
  AgentDto,
  BiltyDto,
  CompanyProfileDto,
  LoadDto,
  StickerSettings,
} from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { StickerSheet } from '@/components/sticker-sheet';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';
import { stickerItems } from '@/lib/stickers';
import { type StickerSearch, stickerOptions } from '../../options';
import { StickerToolbar } from '../../sticker-toolbar';

export const metadata: Metadata = { title: 'Marking stickers' };

/** One marking sticker per package of a bilty, in the company's chosen layout. */
export default async function BiltyStickersPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<StickerSearch>;
}) {
  await requireAdminUser();
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const [bilty, company, settings, agents] = await Promise.all([
    adminFetch<BiltyDto>(`/bilties/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<CompanyProfileDto>('/settings/company'),
    adminFetch<StickerSettings>('/settings/stickers'),
    // Agents are a master; without access to them, stickers print without the agent.
    adminFetch<AgentDto[]>('/agents').catch(() => [] as AgentDto[]),
  ]);
  if (bilty.status === 'CANCELLED') notFound();
  // On a load, destination counts ("12 to MAS") come from the whole load.
  const load = bilty.load
    ? await adminFetch<LoadDto>(`/loads/${bilty.load.id}`).catch(() => null)
    : null;
  const items = stickerItems({
    bilties: [bilty],
    company,
    load,
    agents,
    markCode: settings.markCode,
  });
  const o = stickerOptions(search, items.length, settings);

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <Suspense>
        <StickerToolbar
          backHref={`/admin/bilties/${id}`}
          backLabel={`Back to ${bilty.number}`}
          choice={o.choice}
          perPage={o.layout.perPage}
          skip={o.skip}
          cutLines={o.cutLines}
          stickers={items.length}
          pages={o.pages}
          templates={settings.templates.map((t) => ({ id: t.id, name: t.name }))}
          templateId={o.template.id}
        />
      </Suspense>
      <StickerSheet
        items={items}
        template={o.template}
        layout={o.layout}
        skip={o.skip}
        cutLines={o.cutLines}
      />
    </div>
  );
}
