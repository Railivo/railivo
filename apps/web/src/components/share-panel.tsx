'use client';

import { SHARE_DAYS, type ShareKind, type ShareLinkDto, whatsappNumber } from '@railivo/shared';
import { Check, Copy, Link2, Mail, MessageCircle, Share2, X } from 'lucide-react';
import { useEffect, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { createShareLinkAction, revokeShareLinkAction } from '@/app/admin/share-actions';
import { Hint } from './hint';
import { buttonClass } from './ui';

export interface ShareRecipient {
  /** e.g. "Consignee", "Agent at HWH". */
  label: string;
  name: string;
  mobile: string | null;
}

/**
 * Makes a private link to a bilty or a load and sends it by WhatsApp, email or copy. Earlier
 * links are listed with how often they were opened, and can be withdrawn.
 */
export function SharePanel({
  kind,
  id,
  title,
  message,
  recipients,
  links,
  revalidate,
  buttonLabel = 'Share',
  primary = false,
  hint,
}: {
  kind: ShareKind;
  id: string;
  /** Shown in the panel, e.g. "Bilty NL/RJT/RAIL/26-27/0001". */
  title: string;
  /** The WhatsApp / email text; the link is added at the end. */
  message: string;
  recipients: ShareRecipient[];
  links: ShareLinkDto[];
  revalidate: string;
  buttonLabel?: string;
  primary?: boolean;
  /** What this link shows, when it differs from the usual documents. */
  hint?: string;
}) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<number>(30);
  const [made, setMade] = useState<{ url: string; expiresAt: string } | null>(null);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [open]);

  const text = made ? `${message}\n${made.url}` : '';
  const live = links.filter((l) => !l.revokedAt && new Date(l.expiresAt) > new Date());

  if (!open) {
    return (
      <span className="inline-flex items-center gap-1">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={buttonClass(primary ? 'brand' : 'secondary')}
        >
          <Share2 className="size-4" /> {buttonLabel}
        </button>
        <Hint>
          {hint ? `${hint} ` : ''}Makes a private link that opens without a login and can be printed
          or saved as PDF. Send it by WhatsApp or email. It stops working after the days you choose,
          or when you withdraw it.
        </Hint>
      </span>
    );
  }

  // Rendered on the page body so it sits above the dock and is not moved by page animations.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Share ${title}`}
      className="fixed inset-0 z-50 grid grid-cols-1 place-items-end bg-black/30 p-3 sm:place-items-center"
    >
      <div className="animate-[rise_0.25s_cubic-bezier(0.22,1,0.36,1)] w-full max-w-md rounded-3xl bg-white p-5 shadow-float">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Share</p>
            <h2 className="font-semibold text-ink">{title}</h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="grid size-9 place-items-center rounded-full hover:bg-black/5"
          >
            <X className="size-4" />
          </button>
        </div>

        {!made ? (
          <div className="mt-4 space-y-3">
            <fieldset>
              <legend className="block text-sm font-medium text-slate-700">Link works for</legend>
              <div className="mt-1 flex gap-2">
                {SHARE_DAYS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    aria-pressed={days === d}
                    className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${
                      days === d
                        ? 'border-ink bg-ink text-white'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {d} days
                  </button>
                ))}
              </div>
            </fieldset>
            {error ? <p className="text-sm text-red-700">{error}</p> : null}
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await createShareLinkAction(kind, id, days, revalidate);
                  if (res.url && res.expiresAt) setMade({ url: res.url, expiresAt: res.expiresAt });
                  else setError(res.error);
                })
              }
              className={`${buttonClass('primary')} w-full`}
            >
              <Link2 className="size-4" /> {pending ? 'Making the link…' : 'Make private link'}
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="flex items-center gap-2 rounded-xl bg-canvas px-3 py-2">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-600">
                {made.url}
              </span>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(made.url);
                  setCopied(true);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700"
              >
                {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Works until{' '}
              {new Date(made.expiresAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}.
            </p>
            <div className="space-y-2">
              {recipients.map((r) => {
                const wa = whatsappNumber(r.mobile);
                return (
                  <a
                    key={r.label}
                    href={wa ? `https://wa.me/${wa}?text=${encodeURIComponent(text)}` : undefined}
                    target="_blank"
                    rel="noreferrer"
                    aria-disabled={!wa}
                    className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
                      wa
                        ? 'border-rail/30 bg-rail-soft/40 hover:bg-rail-soft'
                        : 'pointer-events-none border-slate-200 opacity-50'
                    }`}
                  >
                    <span>
                      <span className="block font-semibold text-ink">WhatsApp {r.label}</span>
                      <span className="text-xs text-slate-500">
                        {r.name}
                        {r.mobile ? ` · ${r.mobile}` : ' · no mobile saved'}
                      </span>
                    </span>
                    <MessageCircle className="size-5 text-rail" />
                  </a>
                );
              })}
              <a
                href={`https://wa.me/?text=${encodeURIComponent(text)}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 px-4 py-3 text-sm hover:bg-slate-50"
              >
                <span className="font-semibold text-ink">WhatsApp someone else</span>
                <MessageCircle className="size-5 text-slate-500" />
              </a>
              <a
                href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text)}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 px-4 py-3 text-sm hover:bg-slate-50"
              >
                <span className="font-semibold text-ink">Email</span>
                <Mail className="size-5 text-slate-500" />
              </a>
            </div>
          </div>
        )}

        {live.length ? (
          <div className="mt-5 border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Links already sent
            </p>
            <ul className="mt-1 divide-y divide-slate-100 text-xs">
              {live.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="text-slate-600">
                    {new Date(l.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                    })}
                    {l.createdByName ? ` by ${l.createdByName}` : ''} · opened {l.viewCount}×
                  </span>
                  <button
                    type="button"
                    disabled={pending}
                    title="Stop this link working"
                    onClick={() =>
                      start(async () => void (await revokeShareLinkAction(l.id, revalidate)))
                    }
                    className="font-semibold text-red-700 hover:underline"
                  >
                    Withdraw
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
