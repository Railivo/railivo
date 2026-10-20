'use client';

import type { LoadBiltyRow } from '@railivo/shared';
import { type ReactNode, useActionState, useState, useTransition } from 'react';
import { FormAlert, SubmitButton } from '@/components/form';
import { buttonClass } from '@/components/ui';
import { formatKg } from '@/lib/amounts';
import type { FormState } from '@/lib/forms';
import {
  addBiltiesAction,
  ewayUpdatedAction,
  loadStepAction,
  markLoadedAction,
  receiveAction,
  removeBiltyAction,
} from '../actions';

type Action = (prev: FormState, form: FormData) => Promise<FormState>;

const inputClass =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm';

function NoteField({ label = 'Note (optional)' }: { label?: string }) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <input name="note" maxLength={500} className={inputClass} />
    </label>
  );
}

function ActionForm({
  action,
  children,
  className = 'space-y-3',
}: {
  action: Action;
  children: (state: FormState) => ReactNode;
  className?: string;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, {});
  return (
    <form action={formAction} className={className}>
      <FormAlert state={state} />
      {children(state)}
    </form>
  );
}

export function MarkLoadedForm({ loadId }: { loadId: string }) {
  return (
    <ActionForm action={markLoadedAction.bind(null, loadId)}>
      {(state) => (
        <>
          <label className="block text-sm font-medium text-slate-700">
            Who confirmed the loading? <span className="text-red-600">*</span>
            <input
              name="reportedBy"
              required
              maxLength={120}
              placeholder="e.g. Leaseholder Mr Shah by phone"
              className={inputClass}
            />
          </label>
          {state.fieldErrors?.reportedBy ? (
            <p className="text-sm text-red-600">{state.fieldErrors.reportedBy}</p>
          ) : null}
          <NoteField />
          <SubmitButton pendingText="Saving…">Mark loaded</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function StepForm({
  loadId,
  step,
  label,
  variant = 'primary',
  withNote = true,
  confirm,
}: {
  loadId: string;
  step: 'departed' | 'arrived' | 'cancel';
  label: string;
  variant?: 'primary' | 'danger';
  withNote?: boolean;
  /** Asks before submitting, for actions that are hard to undo. */
  confirm?: string;
}) {
  return (
    <ActionForm action={loadStepAction.bind(null, loadId, step)}>
      {() => (
        <>
          {withNote ? <NoteField /> : null}
          <ConfirmSubmit variant={variant} confirm={confirm}>
            {label}
          </ConfirmSubmit>
        </>
      )}
    </ActionForm>
  );
}

function ConfirmSubmit({
  children,
  variant,
  confirm,
}: {
  children: ReactNode;
  variant: 'primary' | 'danger';
  confirm?: string;
}) {
  const [asking, setAsking] = useState(false);
  if (!confirm || asking) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {asking ? <span className="text-sm text-slate-700">{confirm}</span> : null}
        <SubmitButton variant={variant} pendingText="Saving…">
          {asking ? 'Yes, go ahead' : children}
        </SubmitButton>
        {asking ? (
          <button
            type="button"
            className={buttonClass('secondary')}
            onClick={() => setAsking(false)}
          >
            No
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <button type="button" className={buttonClass(variant)} onClick={() => setAsking(true)}>
      {children}
    </button>
  );
}

/** A ticked list of bilties submitted as `biltyId`, with select-all. */
function BiltyChecklist({
  rows,
  defaultChecked,
  render,
}: {
  rows: { id: string; number: string }[];
  defaultChecked: boolean;
  render: (row: { id: string; number: string }) => ReactNode;
}) {
  const [checked, setChecked] = useState(
    () => new Set(defaultChecked ? rows.map((r) => r.id) : []),
  );
  const all = checked.size === rows.length;
  return (
    <div className="rounded-xl border border-slate-200">
      <label className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={all}
          aria-label="Select all"
          onChange={() => setChecked(new Set(all ? [] : rows.map((r) => r.id)))}
          className="h-4 w-4"
        />
        Select all ({checked.size} of {rows.length})
      </label>
      <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
        {rows.map((row) => (
          <label
            key={row.id}
            className="flex cursor-pointer items-start gap-2 px-3 py-2 text-sm hover:bg-slate-50"
          >
            <input
              type="checkbox"
              name="biltyId"
              value={row.id}
              checked={checked.has(row.id)}
              onChange={() =>
                setChecked((current) => {
                  const next = new Set(current);
                  if (next.has(row.id)) next.delete(row.id);
                  else next.add(row.id);
                  return next;
                })
              }
              aria-label={row.number}
              className="mt-0.5 h-4 w-4"
            />
            <span className="min-w-0 flex-1">{render(row)}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

export interface EligibleBilty {
  id: string;
  number: string;
  biltyDate: string;
  destination: string;
  destinationCode: string | null;
  consigneeName: string;
  packages: number;
  chargeableWeightGrams: number;
  matchesDestination: boolean;
}

export function AddBiltiesForm({ loadId, bilties }: { loadId: string; bilties: EligibleBilty[] }) {
  const sorted = [...bilties].sort(
    (a, b) => Number(b.matchesDestination) - Number(a.matchesDestination),
  );
  const byId = new Map(sorted.map((b) => [b.id, b]));
  return (
    <ActionForm action={addBiltiesAction.bind(null, loadId)}>
      {() => (
        <>
          <BiltyChecklist
            rows={sorted}
            defaultChecked={false}
            render={(row) => {
              const b = byId.get(row.id) as EligibleBilty;
              return (
                <span className="flex flex-wrap justify-between gap-x-4">
                  <span>
                    <span className="font-mono text-xs font-semibold">{b.number}</span>{' '}
                    <span className="text-slate-600">
                      → {b.destinationCode ?? b.destination} · {b.consigneeName}
                    </span>
                    {b.matchesDestination ? null : (
                      <span className="ml-1 text-xs text-amber-700">(different destination)</span>
                    )}
                  </span>
                  <span className="tabular-nums text-slate-500">
                    {b.packages} pkg · {formatKg(b.chargeableWeightGrams)}
                  </span>
                </span>
              );
            }}
          />
          <SubmitButton pendingText="Adding…">Add ticked bilties</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function ReceiveForm({ loadId, bilties }: { loadId: string; bilties: LoadBiltyRow[] }) {
  return (
    <ActionForm action={receiveAction.bind(null, loadId)}>
      {() => (
        <>
          <p className="text-sm text-slate-600">
            Tick the bilties that have been received at the destination parcel office.
          </p>
          <BiltyChecklist
            rows={bilties}
            defaultChecked
            render={(row) => {
              const b = bilties.find((x) => x.id === row.id) as LoadBiltyRow;
              return (
                <span>
                  <span className="font-mono text-xs font-semibold">{b.number}</span>{' '}
                  <span className="text-slate-600">
                    {b.consigneeName} · {b.packages} pkg
                  </span>
                </span>
              );
            }}
          />
          <NoteField />
          <SubmitButton pendingText="Saving…">Mark received</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function EwayForm({ bilties, revalidate }: { bilties: LoadBiltyRow[]; revalidate: string }) {
  return (
    <ActionForm action={ewayUpdatedAction.bind(null, revalidate)}>
      {() => (
        <>
          <BiltyChecklist
            rows={bilties}
            defaultChecked={false}
            render={(row) => {
              const b = bilties.find((x) => x.id === row.id) as LoadBiltyRow;
              return (
                <span>
                  <span className="font-mono text-xs font-semibold">{b.number}</span>{' '}
                  <span className="text-slate-600">E-way bill {b.ewayBillNumber}</span>
                </span>
              );
            }}
          />
          <SubmitButton variant="secondary" pendingText="Saving…">
            Mark ticked as updated
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function RemoveBiltyButton({
  loadId,
  biltyId,
  number,
}: {
  loadId: string;
  biltyId: string;
  number: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <span>
      <button
        type="button"
        disabled={pending}
        aria-label={`Take ${number} off the load`}
        className="text-sm font-medium text-red-700 hover:underline disabled:opacity-60"
        onClick={() =>
          start(async () => {
            const result = await removeBiltyAction(loadId, biltyId);
            setError(result.error);
          })
        }
      >
        {pending ? 'Removing…' : 'Remove'}
      </button>
      {error ? <span className="block text-xs text-red-700">{error}</span> : null}
    </span>
  );
}
