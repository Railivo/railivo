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
  missedTrainAction,
  receiveAction,
  removeBiltyAction,
  trainLateAction,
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

/** The load missed its train: the new train, date and why (decision 0057). */
export function MissedTrainForm({ loadId }: { loadId: string }) {
  return (
    <ActionForm action={missedTrainAction.bind(null, loadId)}>
      {(state) => (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              New train number <span className="text-red-600">*</span>
              <input
                name="trainNumber"
                required
                maxLength={6}
                placeholder="e.g. 12905"
                className={inputClass}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Train name
              <input name="trainName" maxLength={120} className={inputClass} />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Departure date <span className="text-red-600">*</span>
              <input name="departureDate" type="date" required className={inputClass} />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Expected arrival
              <input name="expectedArrivalDate" type="date" className={inputClass} />
            </label>
          </div>
          {state.fieldErrors?.trainNumber || state.fieldErrors?.departureDate ? (
            <p className="text-sm text-red-600">
              {state.fieldErrors.trainNumber ?? state.fieldErrors.departureDate}
            </p>
          ) : null}
          {state.fieldErrors?.expectedArrivalDate ? (
            <p className="text-sm text-red-600">{state.fieldErrors.expectedArrivalDate}</p>
          ) : null}
          <label className="block text-sm font-medium text-slate-700">
            Why was it missed? <span className="text-red-600">*</span>
            <input
              name="reason"
              required
              maxLength={300}
              placeholder="e.g. Parcel van was full"
              className={inputClass}
            />
          </label>
          {state.fieldErrors?.reason ? (
            <p className="text-sm text-red-600">{state.fieldErrors.reason}</p>
          ) : null}
          <SubmitButton
            variant="secondary"
            pendingText="Saving…"
            hint="Moves the whole load to the new train and date. Each bilty keeps its status; its history records the missed train and the reason, and the sender and receiver are told the new train when messages are on. Change the lease, if needed, with Edit."
          >
            Move to this train
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

/** The train is running late: the new expected arrival and why (decision 0058). */
export function TrainLateForm({ loadId, current }: { loadId: string; current: string | null }) {
  return (
    <ActionForm action={trainLateAction.bind(null, loadId)}>
      {(state) => (
        <>
          <label className="block text-sm font-medium text-slate-700">
            New expected arrival <span className="text-red-600">*</span>
            <input
              name="expectedArrivalDate"
              type="date"
              required
              defaultValue={current ?? undefined}
              className={inputClass}
            />
          </label>
          {state.fieldErrors?.expectedArrivalDate ? (
            <p className="text-sm text-red-600">{state.fieldErrors.expectedArrivalDate}</p>
          ) : null}
          <label className="block text-sm font-medium text-slate-700">
            Why is it late? <span className="text-red-600">*</span>
            <input
              name="reason"
              required
              maxLength={300}
              placeholder="e.g. Line blocked by floods"
              className={inputClass}
            />
          </label>
          {state.fieldErrors?.reason ? (
            <p className="text-sm text-red-600">{state.fieldErrors.reason}</p>
          ) : null}
          <SubmitButton
            variant="secondary"
            pendingText="Saving…"
            hint="Saves the new expected arrival. Customers see it when tracking; each bilty's history records the delay and the reason, and the sender and receiver are told when messages are on. Statuses don't change."
          >
            Save new arrival date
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
