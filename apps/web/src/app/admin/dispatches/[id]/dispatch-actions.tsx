'use client';

import type { DispatchableBilty, DispatchItemDto } from '@railivo/shared';
import { useState, useTransition } from 'react';
import { ActionForm, BiltyChecklist, ConfirmSubmit, NoteField } from '@/components/action-forms';
import { SubmitButton } from '@/components/form';
import { formatKg } from '@/lib/amounts';
import {
  addToDispatchAction,
  cancelDispatchAction,
  receiveAtHubAction,
  removeFromDispatchAction,
} from '../actions';

export function ReceiveAtHubForm({
  dispatchId,
  items,
}: {
  dispatchId: string;
  items: DispatchItemDto[];
}) {
  const rows = items.map((i) => ({ id: i.biltyId, number: i.number }));
  return (
    <ActionForm action={receiveAtHubAction.bind(null, dispatchId)}>
      {() => (
        <>
          <p className="text-sm text-slate-600">
            Tick what the hub has in hand. Anything short stays “on the way”.
          </p>
          <BiltyChecklist
            rows={rows}
            defaultChecked
            render={(row) => {
              const i = items.find((x) => x.biltyId === row.id) as DispatchItemDto;
              return (
                <span>
                  <span className="font-mono text-xs font-semibold">{i.number}</span>{' '}
                  <span className="text-slate-600">
                    {i.consigneeName} · {i.packages} pkg
                  </span>
                </span>
              );
            }}
          />
          <NoteField />
          <SubmitButton
            pendingText="Saving…"
            hint="Use when the loading agent tells you by phone. Ticked bilties show 'At the hub' and can be put on a load at the hub's stations."
          >
            Mark received at the hub
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function AddToDispatchForm({
  dispatchId,
  bilties,
}: {
  dispatchId: string;
  bilties: DispatchableBilty[];
}) {
  return (
    <ActionForm action={addToDispatchAction.bind(null, dispatchId)}>
      {() => (
        <>
          <BiltyChecklist
            rows={bilties}
            defaultChecked={false}
            render={(row) => {
              const b = bilties.find((x) => x.id === row.id) as DispatchableBilty;
              return (
                <span className="flex flex-wrap justify-between gap-x-4">
                  <span>
                    <span className="font-mono text-xs font-semibold">{b.number}</span>{' '}
                    <span className="text-slate-600">
                      {b.originCode ?? '?'} → {b.destinationCode ?? b.destination} ·{' '}
                      {b.consigneeName}
                    </span>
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
            hint="Adds more bilties to this same dispatch, e.g. ones loaded on the vehicle at the last minute."
          >
            Add ticked bilties
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function CancelDispatchForm({ dispatchId }: { dispatchId: string }) {
  return (
    <ActionForm action={cancelDispatchAction.bind(null, dispatchId)}>
      {() => (
        <ConfirmSubmit
          variant="danger"
          confirm="Cancel this dispatch? Its bilties go back to waiting for a load."
          hint="Only while nothing has reached the hub, e.g. the vehicle did not leave."
        >
          Cancel dispatch
        </ConfirmSubmit>
      )}
    </ActionForm>
  );
}

export function RemoveFromDispatchButton({
  dispatchId,
  biltyId,
  number,
}: {
  dispatchId: string;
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
        aria-label={`Take ${number} off the dispatch`}
        title="Take this bilty off the dispatch; it is back with the branch, waiting for a load"
        className="text-sm font-medium text-red-700 hover:underline disabled:opacity-60"
        onClick={() =>
          start(async () => {
            const result = await removeFromDispatchAction(dispatchId, biltyId);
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
