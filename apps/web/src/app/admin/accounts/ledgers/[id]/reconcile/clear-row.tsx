'use client';

import { useState, useTransition } from 'react';
import { buttonClass } from '@/components/ui';
import { clearLineAction } from '../../../actions';

/** One bank entry: the date the statement shows it, saved straight away. */
export function ClearRow({
  lineId,
  ledgerId,
  date,
  clearedOn,
  canEdit,
}: {
  lineId: string;
  ledgerId: string;
  /** The voucher's date; the bank can't show it earlier. */
  date: string;
  clearedOn: string | null;
  canEdit: boolean;
}) {
  const [value, setValue] = useState(clearedOn ?? date);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string>();
  if (!canEdit) return <span className="text-xs text-slate-500">{clearedOn ?? '–'}</span>;
  const save = (v: string | null) =>
    start(async () => setError((await clearLineAction(lineId, v, ledgerId)).error));
  return (
    <span className="flex flex-wrap items-center justify-end gap-2">
      {clearedOn ? (
        <>
          <span className="text-xs text-slate-600">{clearedOn}</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => save(null)}
            title="Not in the bank statement after all"
            className="text-xs text-red-600 underline"
          >
            Undo
          </button>
        </>
      ) : (
        <>
          <input
            type="date"
            value={value}
            min={date}
            onChange={(e) => setValue(e.target.value)}
            aria-label="Date in the bank statement"
            className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
          />
          <button
            type="button"
            disabled={busy || !value}
            onClick={() => save(value)}
            title="The bank statement shows this entry on that date"
            className={buttonClass('secondary')}
          >
            {busy ? '…' : 'In bank'}
          </button>
        </>
      )}
      {error ? <span className="w-full text-right text-xs text-red-700">{error}</span> : null}
    </span>
  );
}
