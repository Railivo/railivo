'use client';

import {
  APPROVAL_KIND_LABELS,
  APPROVAL_STATUS_LABELS,
  type ApprovalDto,
  formatInr,
} from '@railivo/shared';
import Link from 'next/link';
import { useActionState } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import type { FormState } from '@/lib/forms';
import { decideAction } from './actions';

const TONE: Record<ApprovalDto['status'], string> = {
  PENDING: 'bg-amber-50 text-amber-900',
  APPROVED: 'bg-green-50 text-green-800',
  REJECTED: 'bg-red-50 text-red-800',
  WITHDRAWN: 'bg-slate-100 text-slate-600',
};

function when(iso: string) {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** One request: what is asked, by whom, and approve / reject for those who may decide. */
export function ApprovalCard({ a, showBilty = true }: { a: ApprovalDto; showBilty?: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(
    decideAction.bind(null, a.id, a.entity.id),
    {},
  );
  return (
    <div className="rise space-y-3 rounded-3xl border border-white/80 bg-white p-5 shadow-soft">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold text-ink">
          {APPROVAL_KIND_LABELS[a.kind]}
          {showBilty ? (
            <>
              {' · '}
              <Link href={a.entity.href} className="font-mono text-brand-700 hover:underline">
                {a.entity.label}
              </Link>
            </>
          ) : null}
        </p>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[a.status]}`}>
          {APPROVAL_STATUS_LABELS[a.status]}
        </span>
      </div>
      {a.kind === 'OVER_CREDIT_LIMIT' ? (
        <p className="text-sm text-slate-700">
          {a.details.partyName} already owes <strong>{formatInr(a.details.owedPaise)}</strong> on
          TBB bilties. This one adds {formatInr(a.details.biltyPaise)}, taking them to{' '}
          <strong>{formatInr(a.details.owedPaise + a.details.biltyPaise)}</strong> against a credit
          limit of {formatInr(a.details.limitPaise)}.
        </p>
      ) : (
        <p className="text-sm text-slate-700">
          Freight <strong>{formatInr(a.details.freightPaise)}</strong> is{' '}
          <strong>{a.details.discountPercent}%</strong> below the rate master’s{' '}
          {formatInr(a.details.masterFreightPaise)} (floor {a.details.floorPercent}%).
        </p>
      )}
      <p className="text-xs text-slate-500">
        Asked by {a.requestedByName ?? 'someone'} · {when(a.createdAt)}
        {a.decidedAt
          ? ` · ${APPROVAL_STATUS_LABELS[a.status]} by ${a.decidedByName ?? 'someone'} · ${when(a.decidedAt)}`
          : ''}
      </p>
      {a.decisionNote ? <p className="text-sm text-slate-700">“{a.decisionNote}”</p> : null}
      {a.canDecide && !state.success ? (
        <form action={action} className="space-y-2">
          <FormAlert state={state} />
          <input
            name="note"
            maxLength={300}
            placeholder="Note (needed to reject)"
            aria-label="Note"
            className="block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft"
          />
          {state.fieldErrors?.note ? (
            <p className="text-sm text-red-600">{state.fieldErrors.note}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <SubmitButton
              name="decision"
              value="approve"
              pendingText="Saving…"
              hint="Releases the bilty so it can be loaded, at this price. Recorded with your name."
            >
              Approve
            </SubmitButton>
            <SubmitButton
              name="decision"
              value="reject"
              variant="danger"
              pendingText="Saving…"
              hint="Keeps the bilty on hold. The person who booked it raises the price or cancels it. Say why in the note."
            >
              Reject
            </SubmitButton>
          </div>
        </form>
      ) : state.success ? (
        <FormAlert state={state} />
      ) : a.status === 'PENDING' ? (
        <p className="text-xs text-slate-500">
          Waiting for someone with full access to bilties (not the person who asked).
        </p>
      ) : null}
    </div>
  );
}
