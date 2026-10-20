import type { BiltyDto, CompanyProfileDto } from '@railivo/shared';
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

/** One marking sticker per package of a bilty. */
export default async function BiltyStickersPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<StickerSearch>;
}) {
  await requireAdminUser();
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const [bilty, company] = await Promise.all([
    adminFetch<BiltyDto>(`/bilties/${id}`).catch((error) => {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
      throw error;
    }),
    adminFetch<CompanyProfileDto>('/settings/company'),
  ]);
  if (bilty.status === 'CANCELLED') notFound();
  const count = Math.max(1, bilty.packages);
  const o = stickerOptions(search, count);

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
          stickers={count}
          pages={o.pages}
        />
      </Suspense>
      <StickerSheet
        bilties={[bilty]}
        company={company}
        layout={o.layout}
        skip={o.skip}
        cutLines={o.cutLines}
      />
    </div>
  );
}
