import { PHOTO_CATEGORY_LABELS, type PublicPhotoDto } from '@railivo/shared';

/** A claim's photos (decision 0052); each opens full size from its short-lived link. */
export function ClaimPhotos({ photos }: { photos: PublicPhotoDto[] }) {
  if (!photos.length) return <p className="text-sm text-slate-500">No photos yet.</p>;
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {photos.map((p) => (
        <li key={p.id}>
          <a
            href={p.url}
            target="_blank"
            rel="noreferrer"
            title={p.caption ?? PHOTO_CATEGORY_LABELS[p.category]}
            className="block aspect-square overflow-hidden rounded-xl bg-slate-100 shadow-soft"
          >
            {/* biome-ignore lint/performance/noImgElement: short-lived private links can't go through the image optimiser */}
            <img
              src={p.url}
              alt={p.caption ?? 'Claim photo'}
              loading="lazy"
              className="size-full object-cover"
            />
          </a>
        </li>
      ))}
    </ul>
  );
}
