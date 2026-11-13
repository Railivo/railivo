'use client';

import { CheckCircle2 } from 'lucide-react';
import { useState, useTransition } from 'react';
import { buttonClass } from '@/components/ui';
import { respondAction } from './actions';

/** Accept work given to you, or give it back to the office with a reason (decision 0042). */
export function RespondToWork({
  id,
  accepted,
  area = 'leaseholder',
}: {
  id: string;
  accepted: boolean;
  area?: 'leaseholder' | 'agent';
}) {
  const [pending, start] = useTransition();
  const [giving, setGiving] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const send = (accept: boolean) =>
    start(async () => {
      const r = await respondAction(area, id, accept, note);
      setError(r.error ?? r.fieldErrors?.note);
      if (!r.error && !r.fieldErrors) setGiving(false);
    });

  if (accepted) {
    return (
      <p className="flex items-center gap-2 px-1 text-sm font-medium text-green-700">
        <CheckCircle2 className="size-4" /> You accepted this. The office will confirm the booking.
      </p>
    );
  }
  return (
    <div className="space-y-2 px-1">
      {giving ? (
        <div className="space-y-2">
          <label className="block text-sm font-medium text-slate-700">
            Why can’t you take it?
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. No space on this train this week"
              className="mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => send(false)}
              className={buttonClass('danger')}
            >
              {pending ? 'Sending…' : 'Give back'}
            </button>
            <button
              type="button"
              onClick={() => setGiving(false)}
              className={buttonClass('secondary')}
            >
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => send(true)}
            className={buttonClass('primary')}
            title="Tells the office you can take it; it stays with you"
          >
            {pending ? 'Sending…' : 'Accept'}
          </button>
          <button
            type="button"
            onClick={() => setGiving(true)}
            className={buttonClass('secondary')}
            title="Hands it back to the office with your reason, so they can give it to someone else"
          >
            Can’t take it
          </button>
        </div>
      )}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </div>
  );
}
