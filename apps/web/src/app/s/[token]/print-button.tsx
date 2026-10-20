'use client';

import { Printer } from 'lucide-react';

/** Opens the browser's print dialog, where "Save as PDF" downloads it. */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white shadow-float"
    >
      <Printer className="size-4" /> Print / Save PDF
    </button>
  );
}
