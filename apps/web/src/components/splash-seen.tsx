'use client';

import { useEffect } from 'react';

/** Remembers for this browser session that the opening animation has been shown. */
export function SplashSeen() {
  useEffect(() => {
    try {
      sessionStorage.setItem('rl_splash', '1');
    } catch {
      // Private mode or blocked storage: the animation may show again, which is harmless.
    }
  }, []);
  return null;
}
