import type { PhotoDto } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PhotoGrid } from '@/components/photos';
import { buttonClass } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { requireAgentUser } from '@/lib/session';
import { removeAgentPhotoAction } from '../photo-actions';

export const metadata: Metadata = { title: 'Photos' };

const PAGE = 60;

/** Photos on the agent's bilties and loads, newest first (docs/PLAN.md 5.10). */
export default async function AgentPhotosPage({
  searchParams,
}: {
  searchParams: Promise<{ before?: string }>;
}) {
  const [{ user }, { before }] = await Promise.all([requireAgentUser(), searchParams]);
  const query = before && /^[0-9a-f-]{36}$/i.test(before) ? `?before=${before}` : '';
  const photos = await adminFetch<PhotoDto[]>(`/agent/photos${query}`);
  const last = photos.at(-1);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Photos</h1>
        <p className="text-sm text-slate-600">
          Photos on bilties and loads at your stations, newest first. Take POD photos in the Deliver
          step, and loading photos on a load.
        </p>
      </div>
      <PhotoGrid
        photos={photos}
        userId={user.id}
        remove={removeAgentPhotoAction}
        showRecord
        linkRecords={false}
      />
      {photos.length >= PAGE && last ? (
        <div className="flex justify-center">
          <Link href={`/agent/photos?before=${last.id}`} className={buttonClass('secondary')}>
            Older photos
          </Link>
        </div>
      ) : null}
    </div>
  );
}
