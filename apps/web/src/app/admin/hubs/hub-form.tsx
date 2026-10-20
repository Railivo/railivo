'use client';

import type { AgentDto, BranchDto, HubDto, StationRef } from '@railivo/shared';
import Link from 'next/link';
import { useActionState } from 'react';
import {
  CheckboxField,
  FormAlert,
  SelectField,
  SubmitButton,
  TextAreaField,
  TextField,
} from '@/components/form';
import { StationPicker } from '@/components/station-picker';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveHubAction } from './actions';

export function HubForm({
  hub,
  branches,
  stations,
  agents,
}: {
  hub?: HubDto;
  branches: BranchDto[];
  stations: StationRef[];
  agents: AgentDto[];
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveHubAction.bind(null, hub?.id ?? null),
    {},
  );
  const chosen = new Set(hub?.agents.map((a) => a.id));

  return (
    <Card className="max-w-3xl p-6">
      <form action={action} className="space-y-5">
        <FormAlert state={state} />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Hub name"
            name="name"
            state={state}
            defaultValue={hub?.name}
            placeholder="e.g. Ahmedabad"
            required
          />
          <SelectField
            label="Branch"
            name="branchId"
            state={state}
            defaultValue={hub?.branch.id ?? branches[0]?.id}
            options={branches.map((b) => ({ value: b.id, label: `${b.code} · ${b.name}` }))}
            hint="Loads made at the hub are numbered in this branch."
          />
        </div>
        <StationPicker
          label="Stations the hub loads from"
          name="stationIds"
          stations={stations}
          defaultSelected={hub?.stations.map((s) => s.id)}
        />
        {state.fieldErrors?.stationIds ? (
          <p className="-mt-3 text-sm text-red-600">{state.fieldErrors.stationIds}</p>
        ) : null}
        <fieldset>
          <legend className="block text-sm font-medium text-slate-700">Loading agents</legend>
          <p className="text-xs text-slate-500">
            They see dispatches to this hub in their agent login, confirm what arrived, and make
            loads.
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {agents.map((a) => (
              <label key={a.id} className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  name="agentIds"
                  value={a.id}
                  defaultChecked={chosen.has(a.id)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                {a.name}
                <span className="text-xs text-slate-500">{a.phone}</span>
              </label>
            ))}
            {agents.length === 0 ? (
              <p className="text-sm text-slate-500">Add the agent under Masters → Agents first.</p>
            ) : null}
          </div>
        </fieldset>
        <TextAreaField
          label="Notes"
          name="notes"
          state={state}
          defaultValue={hub?.notes}
          placeholder="e.g. local cartage to Sabarmati, labour arrangements"
        />
        <CheckboxField label="Active" name="isActive" defaultChecked={hub?.isActive ?? true} />
        <div className="flex gap-2">
          <SubmitButton>{hub ? 'Save changes' : 'Add hub'}</SubmitButton>
          <Link href="/admin/hubs" className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}
