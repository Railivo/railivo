'use client';

import { type BiltyWalletDto, formatInr } from '@railivo/shared';
import { WalletCards } from 'lucide-react';
import { useState, useTransition } from 'react';
import { buttonClass, Card } from '@/components/ui';
import { formatDateTime } from '@/lib/dates';

/**
 * Paying a bilty from its customer's wallet (decision 0068), on the bilty page and in the
 * portal. The actions are passed in, so each area calls its own route.
 */
export function WalletPay({
  w,
  pay,
  undo,
  who = 'office',
}: {
  w: BiltyWalletDto;
  /** Pays what is due; returns an error to show, if any. */
  pay?: () => Promise<{ error?: string }>;
  /** Undoes one payment with a reason (office, Deliveries: Full). */
  undo?: (entryId: string, reason: string) => Promise<{ error?: string }>;
  who?: 'office' | 'customer';
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [reason, setReason] = useState('');
  const canPay = pay && w.duePaise > 0;
  const short = w.availablePaise < w.duePaise;
  if (!canPay && w.payments.length === 0) return null;
  return (
    <Card className="space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-semibold text-slate-900">
        <WalletCards className="size-5 text-brand-700" aria-hidden />
        {who === 'office' ? `${w.name}'s wallet` : 'Your wallet'}
      </h2>
      <p className="text-sm text-slate-600">
        Can still spend <strong className="tabular-nums">{formatInr(w.availablePaise)}</strong>
        {w.duePaise > 0 ? (
          <>
            {' · '}due on this bilty{' '}
            <strong className="tabular-nums">{formatInr(w.duePaise)}</strong>
          </>
        ) : null}
      </p>
      {canPay ? (
        <button
          type="button"
          disabled={pending || short}
          title={
            short
              ? 'There is not enough in the wallet, with the credit allowed, to pay this.'
              : 'Takes what is due from the wallet. The bilty counts it as received.'
          }
          onClick={() =>
            start(async () => {
              const res = await pay();
              setError(res.error);
            })
          }
          className={buttonClass('primary')}
        >
          {pending ? 'Paying…' : `Pay ${formatInr(w.duePaise)} from wallet`}
        </button>
      ) : null}
      {canPay && short ? (
        <p className="text-sm text-amber-800">
          {who === 'office'
            ? 'Not enough in the wallet with the credit allowed. Add money to it first.'
            : 'Not enough in your wallet. Pay the office to add money to it.'}
        </p>
      ) : null}
      {w.payments.length ? (
        <ul className="divide-y divide-slate-100 text-sm">
          {w.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className={p.cancelledAt ? 'text-slate-400 line-through' : ''}>
                {formatInr(p.amountPaise)} paid from the wallet · {formatDateTime(p.createdAt)}
                {p.createdByName ? ` · ${p.createdByName}` : ''}
              </span>
              {undo && !p.cancelledAt ? (
                <span className="flex gap-2">
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Why undo?"
                    aria-label="Reason for undoing"
                    className="rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    disabled={pending || reason.trim().length < 3}
                    title="Puts the money back in the wallet; the bilty is due again."
                    onClick={() =>
                      start(async () => {
                        const res = await undo(p.id, reason);
                        setError(res.error);
                        if (!res.error) setReason('');
                      })
                    }
                    className={buttonClass('danger')}
                  >
                    Undo
                  </button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
