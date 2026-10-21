'use client';

import { useState, useTransition } from 'react';
import { WithHint } from '@/components/hint';
import { buttonClass } from '@/components/ui';
import { syncBooksAction } from './actions';

/** Brings bilties, payments, remittances, loading charges and notes into the books. */
export function SyncBooksButton() {
  const [busy, start] = useTransition();
  const [result, setResult] = useState<{ error?: string; success?: string }>({});
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <WithHint hint="Posts the vouchers for bilties, payments received, agent remittances, loading charges and credit/debit notes recorded before the accounts book was used. Safe to run again: nothing is posted twice.">
        <button
          type="button"
          disabled={busy}
          onClick={() => start(async () => setResult(await syncBooksAction()))}
          className={buttonClass('secondary')}
        >
          {busy ? 'Bringing in…' : 'Bring in past records'}
        </button>
      </WithHint>
      {result.success ? <span className="text-sm text-green-700">{result.success}</span> : null}
      {result.error ? <span className="text-sm text-red-700">{result.error}</span> : null}
    </span>
  );
}
