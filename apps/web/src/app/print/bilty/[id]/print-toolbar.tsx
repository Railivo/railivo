'use client';

import Link from 'next/link';
import { useEffect } from 'react';

export function PrintToolbar({
  backHref,
  backLabel = 'Back to bilty',
  note,
  autoPrint = false,
}: {
  backHref: string;
  backLabel?: string;
  note: string;
  /** Opens the print dialog as soon as the page is shown (quick bilty). */
  autoPrint?: boolean;
}) {
  useEffect(() => {
    if (autoPrint) window.print();
  }, [autoPrint]);
  return (
    <div className="print:hidden sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
      <Link href={backHref} className="text-sm text-slate-600 hover:text-slate-900">
        ← {backLabel}
      </Link>
      <div className="flex items-center gap-3">
        <span className="text-sm text-slate-500">
          {note} To save a PDF, choose “Save as PDF” in the print dialog.
        </span>
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
        >
          Print
        </button>
      </div>
    </div>
  );
}
