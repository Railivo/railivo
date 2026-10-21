'use client';

import type { LoadBiltyRow, WorkflowChecklistDto } from '@railivo/shared';
import { useState, useTransition } from 'react';
import {
  ActionForm,
  BiltyChecklist,
  ConfirmSubmit,
  inputClass,
  NoteField,
  WorkflowChecklists,
} from '@/components/action-forms';
import { SubmitButton } from '@/components/form';
import { formatKg } from '@/lib/amounts';
import {
  addBiltiesAction,
  ewayUpdatedAction,
  loadStepAction,
  markLoadedAction,
  receiveAction,
  removeBiltyAction,
} from '../actions';

export function MarkLoadedForm({
  loadId,
  checklists,
}: {
  loadId: string;
  checklists?: WorkflowChecklistDto[];
}) {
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
          <WorkflowChecklists lists={checklists} />
          <NoteField />
          <SubmitButton
            pendingText="Saving…"
            hint="Tells Railivo the parcels are in the train. Every bilty on the load becomes 'Handed to rail'. Bilties can't be added or taken off after this."
          >
            Mark loaded
          </SubmitButton>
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
  hint,
  checklists,
}: {
  loadId: string;
  step: 'departed' | 'arrived' | 'cancel';
  label: string;
  variant?: 'primary' | 'danger';
  withNote?: boolean;
  /** Asks before submitting, for actions that are hard to undo. */
  confirm?: string;
  /** Explains what the step does. */
  hint?: string;
  checklists?: WorkflowChecklistDto[];
}) {
  return (
    <ActionForm action={loadStepAction.bind(null, loadId, step)}>
      {() => (
        <>
          <WorkflowChecklists lists={checklists} />
          {withNote ? <NoteField /> : null}
          <ConfirmSubmit variant={variant} confirm={confirm} hint={hint}>
            {label}
          </ConfirmSubmit>
        </>
      )}
    </ActionForm>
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
  /** Came through this hub dispatch. */
  dispatchNumber: string | null;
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
                    {b.dispatchNumber ? (
                      <span className="ml-1 text-xs text-rail">(via hub, {b.dispatchNumber})</span>
                    ) : null}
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
          <SubmitButton
            pendingText="Adding…"
            hint="Puts the ticked bilties on this load. They show as 'Added to load' and are printed on the manifest."
          >
            Add ticked bilties
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function ReceiveForm({
  loadId,
  bilties,
  checklists,
}: {
  loadId: string;
  bilties: LoadBiltyRow[];
  checklists?: WorkflowChecklistDto[];
}) {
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
          <WorkflowChecklists lists={checklists} />
          <NoteField />
          <SubmitButton
            pendingText="Saving…"
            hint="Tick only what is in hand at the parcel office. Unticked bilties stay 'Arrived, not received', so a short or missing parcel stays visible."
          >
            Mark received
          </SubmitButton>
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
          <SubmitButton
            variant="secondary"
            pendingText="Saving…"
            hint="Records that you entered the train details on the e-way bill portal yourself. Railivo doesn't change the portal."
          >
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
        title="Take this bilty off the load; it goes back to waiting for a load"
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
