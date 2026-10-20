'use client';

import type { BranchDto, DispatchableBilty, DispatchDto, HubDto } from '@railivo/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useActionState, useState } from 'react';
import { BiltyChecklist } from '@/components/action-forms';
import { FormAlert, SubmitButton, TextAreaField, TextField } from '@/components/form';
import { buttonClass, Card } from '@/components/ui';
import { formatKg } from '@/lib/amounts';
import type { FormState } from '@/lib/forms';
import { createDispatchAction, updateDispatchAction } from './actions';

const selectClass =
  'mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-ink shadow-soft';

function today() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

/** Hub, loading agent and the vehicle details, shared by new and edit. */
function Details({
  hubs,
  hubId,
  onHub,
  dispatch,
  state,
}: {
  hubs: HubDto[];
  hubId: string;
  onHub?: (id: string) => void;
  dispatch?: DispatchDto;
  state: FormState;
}) {
  const hub = hubs.find((h) => h.id === hubId);
  const errors = state.fieldErrors ?? {};
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {onHub ? (
        <label className="block text-sm font-medium text-slate-700">
          Hub <span className="text-red-600">*</span>
          <select
            name="hubId"
            value={hubId}
            onChange={(e) => onHub(e.target.value)}
            className={selectClass}
          >
            {hubs.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({h.stations.map((s) => s.code).join(', ')})
              </option>
            ))}
          </select>
          {errors.hubId ? (
            <span className="mt-1 block text-sm text-red-600">{errors.hubId}</span>
          ) : null}
        </label>
      ) : null}
      <label className="block text-sm font-medium text-slate-700">
        Loading agent
        <select
          key={hubId}
          name="agentId"
          defaultValue={dispatch?.agent?.id ?? hub?.agents[0]?.id ?? ''}
          className={selectClass}
        >
          <option value="">Not decided</option>
          {hub?.agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <TextField
        label="Sent on"
        name="sentOn"
        type="date"
        state={state}
        defaultValue={dispatch?.sentOn ?? today()}
        required
      />
      <TextField
        label="Vehicle number"
        name="vehicleNumber"
        state={state}
        defaultValue={dispatch?.vehicleNumber}
        placeholder="e.g. GJ03AB1234"
      />
      <TextField
        label="Transporter"
        name="transporter"
        state={state}
        defaultValue={dispatch?.transporter}
      />
      <TextField
        label="Driver's mobile"
        name="driverMobile"
        type="tel"
        inputMode="tel"
        state={state}
        defaultValue={dispatch?.driverMobile}
      />
      <TextAreaField
        label="Notes"
        name="notes"
        state={state}
        defaultValue={dispatch?.notes}
        className="sm:col-span-2"
        rows={2}
      />
    </div>
  );
}

export function NewDispatchForm({
  branches,
  branchId,
  hubs,
  bilties,
}: {
  branches: BranchDto[];
  branchId: string;
  hubs: HubDto[];
  bilties: DispatchableBilty[];
}) {
  const router = useRouter();
  const [state, action] = useActionState<FormState, FormData>(createDispatchAction, {});
  const [hubId, setHubId] = useState(hubs[0]?.id ?? '');
  const byId = new Map(bilties.map((b) => [b.id, b]));

  return (
    <form action={action} className="grid max-w-6xl gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="min-w-0 space-y-6">
        <FormAlert state={state} />
        <Card className="space-y-4 p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Bilties to send
            </h2>
            {branches.length > 1 ? (
              <label className="text-sm font-medium text-slate-700">
                Branch{' '}
                <select
                  name="branchId"
                  value={branchId}
                  onChange={(e) => router.push(`/admin/dispatches/new?branchId=${e.target.value}`)}
                  className="ml-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <input type="hidden" name="branchId" value={branchId} />
            )}
          </div>
          {bilties.length === 0 ? (
            <p className="text-sm text-slate-600">
              No rail bilties are waiting for a load in this branch. Bilties already on a load or a
              dispatch are not listed.
            </p>
          ) : (
            <BiltyChecklist
              rows={bilties}
              defaultChecked={false}
              render={(row) => {
                const b = byId.get(row.id) as DispatchableBilty;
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
          )}
          {state.fieldErrors?.biltyIds ? (
            <p className="text-sm text-red-600">{state.fieldErrors.biltyIds}</p>
          ) : null}
        </Card>
      </div>
      <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <Card className="space-y-4 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Dispatch</h2>
          <Details hubs={hubs} hubId={hubId} onHub={setHubId} state={state} />
          <div className="flex flex-col gap-2 pt-2">
            <SubmitButton
              pendingText="Sending…"
              hint="Creates a dispatch number for the vehicle. The loading agent sees it in their login and confirms what arrives."
            >
              Send ticked bilties
            </SubmitButton>
            <Link href="/admin/dispatches" className={buttonClass('secondary')}>
              Cancel
            </Link>
          </div>
        </Card>
      </aside>
    </form>
  );
}

export function EditDispatchForm({ dispatch, hubs }: { dispatch: DispatchDto; hubs: HubDto[] }) {
  const [state, action] = useActionState<FormState, FormData>(
    updateDispatchAction.bind(null, dispatch.id),
    {},
  );
  return (
    <Card className="max-w-3xl p-6">
      <form action={action} className="space-y-5">
        <FormAlert state={state} />
        <Details hubs={hubs} hubId={dispatch.hub.id} dispatch={dispatch} state={state} />
        <div className="flex gap-2">
          <SubmitButton>Save changes</SubmitButton>
          <Link href={`/admin/dispatches/${dispatch.id}`} className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}
