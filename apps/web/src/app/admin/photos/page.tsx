import {
  type BranchDto,
  can,
  PHOTO_CATEGORIES,
  PHOTO_CATEGORY_LABELS,
  type PhotoDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PhotoGrid } from '@/components/photos';
import { buttonClass, Card, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { requireAdminUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Photos' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PAGE = 60;
const field =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

type Search = {
  from?: string;
  to?: string;
  category?: string;
  q?: string;
  branchId?: string;
  before?: string;
};

export default async function PhotosPage({ searchParams }: { searchParams: Promise<Search> }) {
  const [{ user }, s] = await Promise.all([requireAdminUser(), searchParams]);
  const filters = {
    ...(s.from && DATE.test(s.from) ? { from: s.from } : {}),
    ...(s.to && DATE.test(s.to) ? { to: s.to } : {}),
    ...(s.category && (PHOTO_CATEGORIES as readonly string[]).includes(s.category)
      ? { category: s.category }
      : {}),
    ...(s.q?.trim() ? { q: s.q.trim().slice(0, 40) } : {}),
    ...(s.branchId && /^[0-9a-f-]{36}$/i.test(s.branchId) ? { branchId: s.branchId } : {}),
  };
  const query = new URLSearchParams(filters);
  if (s.before && /^[0-9a-f-]{36}$/i.test(s.before)) query.set('before', s.before);
  const [photos, branches] = await Promise.all([
    adminFetch<PhotoDto[]>(`/photos?${query}`),
    adminFetch<BranchDto[]>('/branches'),
  ]);
  const shown = branches.filter(
    (b) => b.isActive && (!user.branchIds.length || user.branchIds.includes(b.id)),
  );
  const last = photos.at(-1);
  const filtered = Object.keys(filters).length > 0;

  return (
    <div className="max-w-6xl space-y-5">
      <PageHeader
        title="Photos"
        description="Every photo on bilties and loads, newest first. Open one to see it full size and the bilty or load it belongs to."
      />
      <Card className="p-4">
        <form className="grid grid-cols-2 gap-3 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr_auto] lg:items-end">
          <label className="col-span-2 block text-sm font-medium text-slate-700 lg:col-span-1">
            Bilty or load number
            <input name="q" defaultValue={filters.q} placeholder="e.g. 0042" className={field} />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Shows
            <select name="category" defaultValue={filters.category ?? ''} className={field}>
              <option value="">Everything</option>
              {PHOTO_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {PHOTO_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </label>
          {shown.length > 1 ? (
            <label className="block text-sm font-medium text-slate-700">
              Branch
              <select name="branchId" defaultValue={filters.branchId ?? ''} className={field}>
                <option value="">All</option>
                {shown.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span className="hidden lg:block" />
          )}
          <label className="block text-sm font-medium text-slate-700">
            From
            <input type="date" name="from" defaultValue={filters.from} className={field} />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            To
            <input type="date" name="to" defaultValue={filters.to} className={field} />
          </label>
          <div className="col-span-2 flex gap-2 lg:col-span-1">
            <button type="submit" className={buttonClass('primary')}>
              Show
            </button>
            {filtered ? (
              <Link href="/admin/photos" className={buttonClass('secondary')}>
                Clear
              </Link>
            ) : null}
          </div>
        </form>
      </Card>
      <PhotoGrid
        photos={photos}
        userId={user.id}
        canRemoveAny={can(user.permissions, 'bilties', 'FULL')}
        showRecord
      />
      {photos.length >= PAGE && last ? (
        <div className="flex justify-center">
          <Link
            href={`/admin/photos?${new URLSearchParams({ ...filters, before: last.id })}`}
            className={buttonClass('secondary')}
          >
            Older photos
          </Link>
        </div>
      ) : null}
    </div>
  );
}
