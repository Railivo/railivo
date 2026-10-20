'use client';

import { Info } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

/**
 * A small ⓘ that explains what something does. Opens on hover, keyboard focus or a tap (phones),
 * closes on Escape, a tap elsewhere, or moving away. Screen readers read the text as the
 * description of the button.
 */
export function Hint({
  children,
  label = 'What does this do?',
  side = 'top',
  tone = 'dark',
}: {
  children: ReactNode;
  /** Read out for the ⓘ itself. */
  label?: string;
  side?: 'top' | 'bottom';
  /** "light" for use on dark backgrounds. */
  tone?: 'dark' | 'light';
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (!ref.current?.contains(e.target as Node)) {
        setOpen(false);
        setPinned(false);
      }
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setPinned(false);
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <span ref={ref} className="relative inline-flex align-middle">
      <button
        type="button"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => {
          if (!pinned) setOpen(false);
        }}
        aria-label={label}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setPinned((p) => !p);
          setOpen((o) => !(o && pinned));
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          if (!pinned) setOpen(false);
        }}
        className={`grid size-6 shrink-0 place-items-center rounded-full transition focus:outline-none focus-visible:ring-2 ${
          tone === 'light'
            ? 'text-white/60 hover:text-white focus-visible:ring-white/40'
            : 'text-ink/40 hover:bg-black/5 hover:text-ink focus-visible:ring-black/10'
        }`}
      >
        <Info className="size-4" strokeWidth={2.25} />
      </button>
      {open ? (
        <span
          id={id}
          role="tooltip"
          className={`animate-[rise_0.18s_cubic-bezier(0.22,1,0.36,1)] absolute left-1/2 z-50 w-64 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl bg-ink px-3 py-2 text-left text-xs leading-relaxed font-normal normal-case tracking-normal text-white shadow-float ${
            side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          {children}
        </span>
      ) : null}
    </span>
  );
}

/** A button (or link) with a ⓘ next to it explaining what it does. */
export function WithHint({ hint, children }: { hint?: ReactNode; children: ReactNode }) {
  if (!hint) return <>{children}</>;
  return (
    <span className="inline-flex items-center gap-1">
      {children}
      <Hint>{hint}</Hint>
    </span>
  );
}
