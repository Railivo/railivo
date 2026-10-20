import type { BiltyDto, CompanyProfileDto, LoadDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { StickerSheet } from '@/components/sticker-sheet';
import { adminFetch } from '@/lib/admin';
import { ApiError } from '@/lib/api';
import { requireAdminUser } from '@/lib/session';
import { type StickerSearch, stickerOptions } from '../../options';
import { StickerToolbar } from '../../sticker-toolbar';

export const metadata: Metadata = { title: 'Marking stickers' };

/** Marking stickers for every package of every bilty on a load, in manifest order. */
export default async function LoadStickersPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<StickerSearch>;
}) {
  await requireAdminUser();
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const [load, company] = await Promise.all([
    adminFetch<LoadDto>(`/loads/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<CompanyProfileDto>('/settings/company'),
  ]);
  const bilties = (
    await Promise.all(load.bilties.map((b) => adminFetch<BiltyDto>(`/bilties/${b.id}`)))
  ).filter((b) => b.status !== 'CANCELLED');
  if (!bilties.length) notFound();
  const count = bilties.reduce((s, b) => s + Math.max(1, b.packages), 0);
  const o = stickerOptions(search, count);

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-white">
      <Suspense>
        <StickerToolbar
          backHref={`/admin/loads/${id}`}
          backLabel={`Back to ${load.number}`}
          choice={o.choice}
          perPage={o.layout.perPage}
          skip={o.skip}
          cutLines={o.cutLines}
          stickers={count}
          pages={o.pages}
        />
      </Suspense>
      <StickerSheet
        bilties={bilties}
        company={company}
        layout={o.layout}
        skip={o.skip}
        cutLines={o.cutLines}
      />
    </div>
  );
}
