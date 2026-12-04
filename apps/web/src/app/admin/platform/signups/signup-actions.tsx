'use client';

import type { SignupApprovedDto } from '@railivo/shared';
import { useState, useTransition } from 'react';
import { buttonClass } from '@/components/ui';
import { approveSignupAction, rejectSignupAction } from './actions';

/** Approve (shows the first sign-in once) or reject with a reason (decision 0074). */
export function SignupActions({ id, company }: { id: string; company: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<SignupApprovedDto>();
  const [reason, setReason] = useState('');
  if (done) {
    return (
      <div className="space-y-1 rounded-2xl bg-rail-soft p-4 text-sm text-ink" role="status">
        <p className="font-semibold">
          {company} is on Railivo, on trial until {done.trialEndsAt}.
        </p>
        <p>
          {done.emailed
            ? `Their first sign-in has been emailed to ${done.email}. In case it doesn't arrive, this password is shown only now:`
            : `Send their first sign-in to ${done.email}. This password is shown only now:`}
        </p>
        <p className="font-mono">
          Company code <strong>{done.companyCode}</strong> · email <strong>{done.email}</strong> ·
          temporary password <strong>{done.temporaryPassword}</strong>
        </p>
        <p className="text-xs text-slate-600">
          They must choose their own password when they first sign in.
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pending}
        title="Makes the company on its chosen plan, on a free trial, with this person as its first super admin, and emails them their first sign-in."
        onClick={() =>
          start(async () => {
            const res = await approveSignupAction(id);
            if ('error' in res) setError(res.error);
            else setDone(res);
          })
        }
        className={buttonClass('primary')}
      >
        {pending ? 'Working…' : 'Approve'}
      </button>
      <input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason to reject"
        aria-label="Reason to reject"
        className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
      />
      <button
        type="button"
        disabled={pending || reason.trim().length < 3}
        onClick={() =>
          start(async () => {
            const res = await rejectSignupAction(id, reason);
            setError(res.error);
          })
        }
        className={buttonClass('danger')}
      >
        Reject
      </button>
      {error ? (
        <p role="alert" className="w-full text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}
