'use client';

import { type ReactNode, useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

/** Must match THEME_COOKIE in lib/theme.ts. */
const COOKIE = 'railivo-theme';

/** Shows the theme on <html> too, so pop-ups rendered outside the area follow it. */
function markRoot(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

/**
 * Wraps a signed-in area (admin, agent) in the browser's chosen theme (decision 0026). Prints,
 * shared links and the public site sit outside it, so they always stay light.
 */
export function ThemeRoot({ theme, children }: { theme: Theme; children: ReactNode }) {
  useEffect(() => {
    markRoot(theme);
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [theme]);
  return (
    <div data-theme={theme} className="theme-root min-h-dvh">
      {children}
    </div>
  );
}

/** The light / dark switch: a knob that slides along a lit track. */
export function ThemeToggle({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial);
  const dark = theme === 'dark';

  function toggle() {
    const next: Theme = dark ? 'light' : 'dark';
    setTheme(next);
    for (const el of document.querySelectorAll<HTMLElement>('.theme-root')) {
      el.dataset.theme = next;
    }
    markRoot(next);
    // A year; read by the server so the next page opens in the same theme without a flash.
    // biome-ignore lint/suspicious/noDocumentCookie: a plain display preference, set from the browser
    document.cookie = `${COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      title={dark ? 'Switch to light' : 'Switch to dark'}
      onClick={toggle}
      className="theme-switch"
    >
      <span className="theme-switch-label theme-switch-light" aria-hidden="true">
        LIGHT
      </span>
      <span className="theme-switch-label theme-switch-dark" aria-hidden="true">
        DARK
      </span>
      <span className="theme-switch-knob" aria-hidden="true" />
    </button>
  );
}
