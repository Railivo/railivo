'use client';

import {
  PHOTO_CATEGORIES,
  PHOTO_CATEGORY_LABELS,
  PHOTO_MAX_BYTES,
  PHOTO_MAX_PIXELS,
  type PhotoCategory,
  type PhotoDto,
} from '@railivo/shared';
import { Camera, ChevronLeft, ChevronRight, ImagePlus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { removePhotoAction, uploadPhotoAction } from '@/app/admin/photo-actions';
import { Hint } from './hint';
import { buttonClass } from './ui';

type Target = { kind: 'bilty' | 'load' | 'claim'; id: string };
/** Sends one photo: the office or the agent upload action. */
export type PhotoUpload = (target: Target, form: FormData) => Promise<{ error?: string }>;

const input =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

/**
 * Makes a photo smaller in the browser (about 1600 px on the long side, JPEG) so uploads work on
 * a phone network. A format the browser can't read is sent as it is, if it is small enough.
 */
async function shrink(file: File): Promise<{ blob: Blob; width?: number; height?: number }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return { blob: file };
  }
  const scale = Math.min(1, PHOTO_MAX_PIXELS / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.82));
  return blob ? { blob, width, height } : { blob: file };
}

/** Add photos from the phone camera or the gallery, several at once. */
export function PhotoUploader({
  target,
  defaultCategory = 'PARCEL',
  upload = uploadPhotoAction,
  lockCategory = false,
}: {
  target: Target;
  defaultCategory?: PhotoCategory;
  upload?: PhotoUpload;
  /** Hide "Shows": every photo is `defaultCategory`, e.g. Damage on a claim. */
  lockCategory?: boolean;
}) {
  const router = useRouter();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState<PhotoCategory>(defaultCategory);
  const [caption, setCaption] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  async function send(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files];
    const problems: string[] = [];
    setErrors([]);
    setProgress({ done: 0, total: list.length });
    for (const [i, file] of list.entries()) {
      const { blob, width, height } = await shrink(file);
      if (blob.size > PHOTO_MAX_BYTES) {
        problems.push(`${file.name}: too large (up to 10 MB)`);
      } else {
        const form = new FormData();
        form.set('file', blob, blob === file ? file.name : 'photo.jpg');
        form.set('category', category);
        if (caption.trim()) form.set('caption', caption.trim());
        if (width) form.set('width', String(width));
        if (height) form.set('height', String(height));
        const res = await upload(target, form);
        if (res.error) problems.push(`${file.name}: ${res.error}`);
      }
      setProgress({ done: i + 1, total: list.length });
    }
    setErrors(problems);
    setProgress(null);
    setCaption('');
    if (camera.current) camera.current.value = '';
    if (gallery.current) gallery.current.value = '';
    router.refresh();
  }

  const busy = progress != null;
  return (
    <div className="space-y-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-3">
      <div className={`grid gap-3 ${lockCategory ? '' : 'sm:grid-cols-[12rem_1fr]'}`}>
        <label
          className={`block text-sm font-medium text-slate-700 ${lockCategory ? 'hidden' : ''}`}
        >
          Shows
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as PhotoCategory)}
            disabled={busy}
            className={input}
          >
            {PHOTO_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {PHOTO_CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Caption (optional)
          <input
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            maxLength={200}
            disabled={busy}
            placeholder="e.g. 4 cartons, seal intact"
            className={input}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => camera.current?.click()}
          className={buttonClass('brand')}
        >
          <Camera className="size-4" aria-hidden /> Take photo
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => gallery.current?.click()}
          className={buttonClass('secondary')}
        >
          <ImagePlus className="size-4" aria-hidden /> Choose photos
        </button>
        <Hint>
          Photos are made smaller on your phone before they are sent, so they upload quickly. They
          are private: only people with access see them, and shared links show them for a short
          time.
        </Hint>
        {progress ? (
          <span className="text-sm text-slate-600" aria-live="polite">
            Uploading {Math.min(progress.done + 1, progress.total)} of {progress.total}…
          </span>
        ) : null}
      </div>
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => send(e.target.files)}
      />
      <input
        ref={gallery}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => send(e.target.files)}
      />
      {errors.length ? (
        <ul className="space-y-0.5 text-sm text-red-700">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const istDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** Thumbnails that open full size; arrows move between photos. */
export function PhotoGrid({
  photos,
  userId,
  canRemoveAny,
  showRecord = false,
  remove = removePhotoAction,
  linkRecords = true,
}: {
  photos: PhotoDto[];
  /** The person who added a photo may remove it on the same day. */
  userId?: string;
  canRemoveAny?: boolean;
  /** Show which bilty or load each photo belongs to (the gallery). */
  showRecord?: boolean;
  remove?: (id: string, reason: string) => Promise<{ error?: string }>;
  /** Link the bilty or load to its office page; off in the agent area. */
  linkRecords?: boolean;
}) {
  const [open, setOpen] = useState<number | null>(null);
  if (!photos.length) return <p className="text-sm text-slate-500">No photos yet.</p>;
  const today = istDay(new Date().toISOString());
  const canRemove = (p: PhotoDto) =>
    Boolean(canRemoveAny || (userId && p.takenById === userId && istDay(p.createdAt) === today));

  return (
    <>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {photos.map((p, i) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => setOpen(i)}
              className="group relative block aspect-square w-full overflow-hidden rounded-xl bg-slate-100 shadow-soft"
              title={p.caption ?? PHOTO_CATEGORY_LABELS[p.category]}
            >
              {/* biome-ignore lint/performance/noImgElement: short-lived private links can't go through the image optimiser */}
              <img
                src={p.url}
                alt={p.caption ?? PHOTO_CATEGORY_LABELS[p.category]}
                loading="lazy"
                className="size-full object-cover transition group-hover:scale-105"
              />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pt-4 pb-1 text-left text-[11px] font-semibold text-white">
                {PHOTO_CATEGORY_LABELS[p.category]}
                {showRecord && (p.bilty || p.load) ? (
                  <span className="block truncate font-mono font-normal opacity-90">
                    {p.bilty?.number ?? p.load?.number}
                  </span>
                ) : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open != null && photos[open] ? (
        <Viewer
          // A fresh viewer per photo, so a half-typed removal reason doesn't carry over.
          key={photos[open].id}
          photos={photos}
          index={open}
          onMove={setOpen}
          onClose={() => setOpen(null)}
          canRemove={canRemove}
          remove={remove}
          linkRecords={linkRecords}
        />
      ) : null}
    </>
  );
}

function Viewer({
  photos,
  index,
  onMove,
  onClose,
  canRemove,
  remove,
  linkRecords,
}: {
  linkRecords: boolean;
  photos: PhotoDto[];
  index: number;
  onMove: (i: number) => void;
  onClose: () => void;
  canRemove: (p: PhotoDto) => boolean;
  remove: (id: string, reason: string) => Promise<{ error?: string }>;
}) {
  const router = useRouter();
  const p = photos[index] as PhotoDto;
  const [removing, setRemoving] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && index > 0) onMove(index - 1);
      if (e.key === 'ArrowRight' && index < photos.length - 1) onMove(index + 1);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [index, photos.length, onClose, onMove]);

  async function confirmRemove() {
    setBusy(true);
    const res = await remove(p.id, reason);
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    onClose();
    router.refresh();
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Photo"
      className="fixed inset-0 z-50 flex flex-col bg-black/90 text-white"
    >
      <div className="flex items-center justify-between gap-3 p-3 text-sm">
        <span>
          {index + 1} of {photos.length} · {PHOTO_CATEGORY_LABELS[p.category]}
        </span>
        <span className="flex items-center gap-3">
          <a href={p.url} target="_blank" rel="noreferrer" className="underline">
            Open full size
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-2 hover:bg-white/10"
          >
            <X className="size-5" aria-hidden />
          </button>
        </span>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-12">
        {index > 0 ? (
          <button
            type="button"
            onClick={() => onMove(index - 1)}
            aria-label="Previous photo"
            className="absolute left-2 rounded-full bg-white/10 p-2 hover:bg-white/20"
          >
            <ChevronLeft className="size-6" aria-hidden />
          </button>
        ) : null}
        {/* biome-ignore lint/performance/noImgElement: short-lived private links can't go through the image optimiser */}
        <img
          src={p.url}
          alt={p.caption ?? PHOTO_CATEGORY_LABELS[p.category]}
          className="max-h-full max-w-full rounded-lg object-contain"
        />
        {index < photos.length - 1 ? (
          <button
            type="button"
            onClick={() => onMove(index + 1)}
            aria-label="Next photo"
            className="absolute right-2 rounded-full bg-white/10 p-2 hover:bg-white/20"
          >
            <ChevronRight className="size-6" aria-hidden />
          </button>
        ) : null}
      </div>
      <div className="space-y-2 p-4 text-sm">
        {p.caption ? <p className="font-medium">{p.caption}</p> : null}
        <p className="text-white/70">
          {p.takenByName ?? 'Someone'} ·{' '}
          {new Date(p.createdAt).toLocaleString('en-IN', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
          {p.bilty ? (
            <>
              {' · '}
              {linkRecords ? (
                <Link href={`/admin/bilties/${p.bilty.id}`} className="underline">
                  {p.bilty.number}
                </Link>
              ) : (
                p.bilty.number
              )}
            </>
          ) : null}
          {p.load ? (
            <>
              {' · '}
              {linkRecords ? (
                <Link href={`/admin/loads/${p.load.id}`} className="underline">
                  {p.load.number}
                </Link>
              ) : (
                p.load.number
              )}
            </>
          ) : null}
        </p>
        {canRemove(p) ? (
          removing ? (
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why remove it? e.g. blurred, wrong bilty"
                aria-label="Reason for removing"
                className="min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-white placeholder:text-white/50"
              />
              <button
                type="button"
                disabled={busy || reason.trim().length < 3}
                onClick={confirmRemove}
                className="rounded-full bg-red-600 px-4 py-2 font-semibold disabled:opacity-50"
              >
                {busy ? 'Removing…' : 'Remove photo'}
              </button>
              <button type="button" onClick={() => setRemoving(false)} className="underline">
                Keep it
              </button>
              {error ? <span className="text-red-300">{error}</span> : null}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setRemoving(true)}
              title="Takes it out of the gallery. It is kept on record with your reason."
              className="text-red-300 underline"
            >
              Remove this photo
            </button>
          )
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
