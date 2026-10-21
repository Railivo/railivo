'use client';

import type { LogoKind } from '@railivo/shared';
import { useRef, useState, useTransition } from 'react';
import { Hint } from '@/components/hint';
import { buttonClass, Card } from '@/components/ui';
import { clearBrandingAction, uploadBrandingAction } from './branding-actions';

const TEXT: Record<LogoKind, { title: string; hint: string; shape: string }> = {
  logo: {
    title: 'Logo',
    hint: 'Printed next to your company name on bilties, manifests, slips, stickers and every other document. A square or wide PNG with a clear background looks best.',
    shape: 'h-16 w-32',
  },
  letterhead: {
    title: 'Letterhead',
    hint: 'A wide image of your letterhead (name, address, GSTIN). Used instead of the printed company details at the top of bills, quotations, receipts and credit/debit notes.',
    shape: 'h-16 w-64',
  },
};

/** Upload or stop using the logo or letterhead. */
export function BrandingCard({
  kind,
  url,
  canEdit,
}: {
  kind: LogoKind;
  url: string | null;
  canEdit: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string>();
  const t = TEXT[kind];

  const upload = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const form = new FormData();
    form.set('file', file);
    start(async () => {
      setError((await uploadBrandingAction(kind, form)).error);
      if (input.current) input.current.value = '';
    });
  };

  return (
    <Card className="flex flex-wrap items-center gap-4 p-4">
      <div
        className={`flex ${t.shape} shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-white`}
      >
        {url ? (
          // biome-ignore lint/performance/noImgElement: short-lived private links can't go through the image optimiser
          <img src={url} alt={t.title} className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="text-xs text-slate-400">No {t.title.toLowerCase()}</span>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
          {t.title} <Hint>{t.hint}</Hint>
        </p>
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => input.current?.click()}
              className={buttonClass('secondary')}
            >
              {busy ? 'Uploading…' : url ? 'Change' : 'Upload'}
            </button>
            {url ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => start(async () => setError((await clearBrandingAction(kind)).error))}
                title="Stops printing it. The image is kept on record."
                className={buttonClass('danger')}
              >
                Don’t use
              </button>
            ) : null}
            <input
              ref={input}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => upload(e.target.files)}
            />
            <span className="text-xs text-slate-500">PNG, JPEG or WebP, up to 3 MB.</span>
          </div>
        ) : null}
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
      </div>
    </Card>
  );
}
