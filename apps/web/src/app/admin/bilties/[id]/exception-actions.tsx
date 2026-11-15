'use client';

import {
  EXCEPTION_ACTION_HINTS,
  EXCEPTION_ACTION_LABELS,
  EXCEPTION_ACTIONS_NEEDING_NOTE,
  type ExceptionAction,
} from '@railivo/shared';
import { useState, useTransition } from 'react';
import { Hint } from '@/components/hint';
import { buttonClass, Card } from '@/components/ui';
import { exceptionAction } from './exception-actions-server';

/** Hold, resume, return, or mark damaged or lost (decision 0054). */
export function ExceptionActions({
  biltyId,
  actions,
}: {
  biltyId: string;
  actions: ExceptionAction[];
}) {
  const [open, setOpen] = useState<ExceptionAction | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  if (!actions.length) return null;

  function run(action: ExceptionAction) {
    start(async () => {
      const res = await exceptionAction(biltyId, action, note);
      setError(res.error);
      if (!res.error) {
        setOpen(null);
        setNote('');
      }
    });
  }

  return (
    <Card className="space-y-3 p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Problem with this shipment?
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {actions.map((a) => (
          <span key={a} className="inline-flex items-center gap-1">
            <button
              type="button"
              disabled={pending}
              aria-pressed={open === a}
              onClick={() => {
                setError(undefined);
                if (EXCEPTION_ACTIONS_NEEDING_NOTE.includes(a)) setOpen(open === a ? null : a);
                else run(a);
              }}
              className={buttonClass('secondary')}
            >
              {EXCEPTION_ACTION_LABELS[a]}
            </button>
            <Hint>{EXCEPTION_ACTION_HINTS[a]}</Hint>
          </span>
        ))}
      </div>
      {open ? (
        <div className="space-y-2">
          <label className="block text-sm font-medium text-slate-700">
            Why
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={300}
              placeholder="e.g. Weighs 42 kg on the scale; the bilty says 30 kg"
              className="mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft"
            />
          </label>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(open)}
            className={buttonClass('primary')}
          >
            {pending ? 'Saving…' : EXCEPTION_ACTION_LABELS[open]}
          </button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
