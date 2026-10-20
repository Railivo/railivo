'use client';

import {
  BILLING_CYCLE_LABELS,
  BILLING_CYCLES,
  type BillingCycle,
  formatInr,
  LOADING_CHARGE_STATUS_LABELS,
  type LoadingChargeDto,
  PAYMENT_MODE_LABELS,
  PAYMENT_MODES,
} from '@railivo/shared';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import {
  addChargeAction,
  approveChargesAction,
  billingCycleAction,
  cancelPaymentAction,
  payAgentAction,
  rejectChargeAction,
} from '@/app/admin/loading-agents/actions';
import type { FormState } from '@/lib/forms';
import { FormAlert, SubmitButton } from './form';
import { WithHint } from './hint';
import { Badge, buttonClass } from './ui';

const inputClass =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-soft';

function today() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function day(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

export function ChargeStatusBadge({ charge }: { charge: LoadingChargeDto }) {
  if (charge.status === 'APPROVED' && charge.paidPaise >= charge.amountPaise) {
    return <Badge tone="green">Paid</Badge>;
  }
  const tone =
    charge.status === 'PENDING' ? 'amber' : charge.status === 'REJECTED' ? 'red' : 'blue';
  return <Badge tone={tone}>{LOADING_CHARGE_STATUS_LABELS[charge.status]}</Badge>;
}

function RejectButton({ id, revalidate }: { id: string; revalidate: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<FormState, FormData>(
    rejectChargeAction.bind(null, id, revalidate),
    {},
  );
  if (state.success) return <span className="text-xs text-slate-500">{state.success}</span>;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Turn down this charge, with a reason. Not possible once part of it is paid."
        className="text-xs font-medium text-red-700 hover:underline"
      >
        Reject
      </button>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-1">
      <input
        name="reason"
        required
        placeholder="Why?"
        aria-label="Reason for rejecting"
        className="w-32 rounded-lg border border-slate-200 px-2 py-1 text-xs"
      />
      <SubmitButton variant="danger" pendingText="…">
        Reject
      </SubmitButton>
      {state.error || state.fieldErrors?.reason ? (
        <span className="text-xs text-red-700">{state.error ?? state.fieldErrors?.reason}</span>
      ) : null}
    </form>
  );
}

/**
 * Charges in a table. Someone who can approve ticks waiting charges and approves them together,
 * or rejects one with a reason.
 */
export function ChargesTable({
  charges,
  canApprove,
  revalidate,
  showAgent = false,
  showFor = true,
}: {
  charges: LoadingChargeDto[];
  canApprove: boolean;
  revalidate: string;
  showAgent?: boolean;
  showFor?: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(
    approveChargesAction.bind(null, revalidate),
    {},
  );
  const pending = charges.filter((c) => c.status === 'PENDING');
  if (!charges.length) return <p className="text-sm text-slate-500">No charges yet.</p>;
  return (
    <form action={action} className="space-y-3">
      <FormAlert state={state} />
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              {canApprove && pending.length ? <th className="w-8 px-3 py-2" /> : null}
              <th className="px-3 py-2">Date</th>
              {showAgent ? <th className="px-3 py-2">Agent</th> : null}
              <th className="px-3 py-2">Charge</th>
              {showFor ? <th className="px-3 py-2">For</th> : null}
              <th className="px-3 py-2 text-right">Amount</th>
              <th className="px-3 py-2">Status</th>
              {canApprove ? <th className="px-3 py-2" /> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {charges.map((c) => (
              <tr key={c.id} className={c.status === 'REJECTED' ? 'text-slate-400' : ''}>
                {canApprove && pending.length ? (
                  <td className="px-3 py-2">
                    {c.status === 'PENDING' ? (
                      <input
                        type="checkbox"
                        name="chargeId"
                        value={c.id}
                        defaultChecked
                        aria-label={`Approve ${c.type} ${formatInr(c.amountPaise)}`}
                        className="h-4 w-4"
                      />
                    ) : null}
                  </td>
                ) : null}
                <td className="px-3 py-2 whitespace-nowrap">{day(c.chargedOn)}</td>
                {showAgent ? <td className="px-3 py-2">{c.agent.name}</td> : null}
                <td className="px-3 py-2">
                  {c.type}
                  {c.note ? <span className="block text-xs text-slate-500">{c.note}</span> : null}
                  <span className="block text-xs text-slate-400">
                    {c.source === 'AGENT' ? 'From the agent' : 'Office'}
                    {c.enteredByName ? ` · ${c.enteredByName}` : ''}
                  </span>
                </td>
                {showFor ? (
                  <td className="px-3 py-2 text-xs">
                    {c.load ? (
                      <Link
                        href={`/admin/loads/${c.load.id}`}
                        className="text-brand-700 hover:underline"
                      >
                        {c.load.number}
                        {c.load.trainNumber ? ` · ${c.load.trainNumber}` : ''}
                      </Link>
                    ) : c.dispatch ? (
                      <Link
                        href={`/admin/dispatches/${c.dispatch.id}`}
                        className="text-brand-700 hover:underline"
                      >
                        {c.dispatch.number}
                      </Link>
                    ) : null}
                  </td>
                ) : null}
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatInr(c.amountPaise)}
                  {c.paidPaise > 0 && c.paidPaise < c.amountPaise ? (
                    <span className="block text-xs text-slate-500">
                      {formatInr(c.paidPaise)} paid
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2">
                  <ChargeStatusBadge charge={c} />
                  {c.rejectReason ? <span className="block text-xs">{c.rejectReason}</span> : null}
                </td>
                {canApprove ? (
                  <td className="px-3 py-2 text-right">
                    {c.status !== 'REJECTED' && c.paidPaise === 0 ? (
                      <RejectButton id={c.id} revalidate={revalidate} />
                    ) : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canApprove && pending.length ? (
        <SubmitButton
          pendingText="Approving…"
          hint="Approved charges are added to what is owed to the agent and appear on their statement. Untick any you are not sure about."
        >
          Approve ticked charges
        </SubmitButton>
      ) : null}
    </form>
  );
}

/** Adds a charge to a load or dispatch, from its page. */
export function AddChargeForm({
  target,
  revalidate,
  types,
  agents,
  defaultAgentId,
  willApprove,
}: {
  target: { loadId?: string; dispatchId?: string };
  revalidate: string;
  types: string[];
  agents: { id: string; name: string }[];
  defaultAgentId?: string | null;
  /** The person adding it can approve, so it is approved straight away. */
  willApprove: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<FormState, FormData>(
    addChargeAction.bind(null, target, revalidate),
    {},
  );
  if (!open) {
    return (
      <WithHint hint="Cartage, labour, railway freight or lease paid by the loading agent for this work. It is added to what you owe them.">
        <button type="button" className={buttonClass('secondary')} onClick={() => setOpen(true)}>
          Add loading charge
        </button>
      </WithHint>
    );
  }
  const errors = state.fieldErrors ?? {};
  return (
    <form
      key={state.success}
      action={action}
      className="space-y-3 rounded-xl border border-slate-200 p-3"
    >
      <FormAlert state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">
          Loading agent
          <select
            name="agentId"
            defaultValue={defaultAgentId ?? agents[0]?.id}
            className={inputClass}
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Charge
          <select name="type" className={inputClass}>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Amount (₹)
          <input name="amount" inputMode="decimal" required className={inputClass} />
          {errors.amountPaise ? (
            <span className="mt-1 block text-sm text-red-600">{errors.amountPaise}</span>
          ) : null}
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Date
          <input name="chargedOn" type="date" defaultValue={today()} className={inputClass} />
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Note (optional)
        <input
          name="note"
          maxLength={300}
          placeholder="e.g. 12 labourers, SBT"
          className={inputClass}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton pendingText="Adding…">Add charge</SubmitButton>
        <button type="button" className={buttonClass('secondary')} onClick={() => setOpen(false)}>
          Close
        </button>
        <span className="text-xs text-slate-500">
          {willApprove
            ? 'You can approve, so it is approved straight away.'
            : 'It waits for approval by accounts.'}
        </span>
      </div>
    </form>
  );
}

export function PayAgentForm({ agentId, owedPaise }: { agentId: string; owedPaise: number }) {
  const [state, action] = useActionState<FormState, FormData>(
    payAgentAction.bind(null, agentId),
    {},
  );
  const errors = state.fieldErrors ?? {};
  return (
    <form key={state.success} action={action} className="space-y-3">
      <FormAlert state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">
          Amount paid (₹)
          <input
            name="amount"
            inputMode="decimal"
            defaultValue={owedPaise ? String(owedPaise / 100) : ''}
            required
            className={inputClass}
          />
          {errors.amountPaise ? (
            <span className="mt-1 block text-sm text-red-600">{errors.amountPaise}</span>
          ) : null}
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Paid on
          <input name="paidOn" type="date" defaultValue={today()} className={inputClass} />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Mode
          <select name="mode" defaultValue="BANK_TRANSFER" className={inputClass}>
            {PAYMENT_MODES.map((m) => (
              <option key={m} value={m}>
                {PAYMENT_MODE_LABELS[m]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Reference
          <input
            name="reference"
            maxLength={80}
            placeholder="UTR / cheque no."
            className={inputClass}
          />
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-700">
        Note (optional)
        <input name="note" maxLength={300} className={inputClass} />
      </label>
      <SubmitButton
        pendingText="Saving…"
        hint="Records money you paid the agent. It settles their oldest approved charges first; it can't be more than what is owed."
      >
        Record payment
      </SubmitButton>
    </form>
  );
}

export function CancelPaymentButton({
  paymentId,
  agentId,
}: {
  paymentId: string;
  agentId: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<FormState, FormData>(
    cancelPaymentAction.bind(null, paymentId, agentId),
    {},
  );
  if (state.success) return <span className="text-xs text-slate-500">{state.success}</span>;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Cancel a payment entered by mistake; the charges it settled are owed again"
        className="text-xs font-medium text-red-700 hover:underline"
      >
        Cancel
      </button>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-1">
      <input
        name="reason"
        required
        placeholder="Why?"
        aria-label="Reason for cancelling"
        className="w-32 rounded-lg border border-slate-200 px-2 py-1 text-xs"
      />
      <SubmitButton variant="danger" pendingText="…">
        Confirm cancel
      </SubmitButton>
      {state.error || state.fieldErrors?.reason ? (
        <span className="text-xs text-red-700">{state.error ?? state.fieldErrors?.reason}</span>
      ) : null}
    </form>
  );
}

export function BillingCycleForm({ agentId, cycle }: { agentId: string; cycle: BillingCycle }) {
  const [state, action] = useActionState<FormState, FormData>(
    billingCycleAction.bind(null, agentId),
    {},
  );
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      <label className="font-medium text-slate-700">
        Billed{' '}
        <select
          name="billingCycle"
          defaultValue={cycle}
          className="ml-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm"
        >
          {BILLING_CYCLES.map((c) => (
            <option key={c} value={c}>
              {BILLING_CYCLE_LABELS[c]}
            </option>
          ))}
        </select>
      </label>
      <SubmitButton
        variant="secondary"
        pendingText="Saving…"
        hint="Sets the statement period this page opens with: Monday to Sunday, or the calendar month."
      >
        Save
      </SubmitButton>
      {state.success ? <span className="text-xs text-rail">{state.success}</span> : null}
      {state.error ? <span className="text-xs text-red-700">{state.error}</span> : null}
    </form>
  );
}
