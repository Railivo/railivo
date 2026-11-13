'use client';

import { useActionState, useEffect, useRef } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import type { FormState } from '@/lib/forms';
import { quickLookupAction } from './actions';

/** One box, ready to type into: Enter finds the last booking and opens the bilty. */
export function QuickLookupForm() {
  const [state, action] = useActionState<FormState, FormData>(quickLookupAction, {});
  const input = useRef<HTMLInputElement>(null);
  // Counter staff start typing straight away, and again after each lookup.
  // biome-ignore lint/correctness/useExhaustiveDependencies: refocus after every answer
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [state]);
  const error = state.fieldErrors?.q;
  return (
    <form action={action} className="space-y-4">
      <FormAlert state={state} />
      <div>
        <label htmlFor="q" className="block text-sm font-medium text-slate-700">
          Consignor’s mobile or GSTIN
        </label>
        <input
          ref={input}
          id="q"
          name="q"
          inputMode="text"
          autoComplete="off"
          spellCheck={false}
          placeholder="98765 43210 or 24ABCDE1234F1Z5"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'q-error' : undefined}
          className={`mt-1 block w-full rounded-xl border bg-white px-4 py-3 font-mono text-lg tracking-wide text-slate-900 shadow-soft focus:outline-none focus:ring-2 focus:ring-brand-500 ${
            error ? 'border-red-400' : 'border-slate-200'
          }`}
        />
        {error ? (
          <p id="q-error" className="mt-1 text-sm text-red-600">
            {error}
          </p>
        ) : null}
      </div>
      <SubmitButton
        pendingText="Finding…"
        hint="Finds this consignor’s last bilty and opens a new one with the same parties, route, goods and rate. Check the packages and weight, then Enter saves and prints."
      >
        Find last booking
      </SubmitButton>
    </form>
  );
}
