'use client';

import {
  AGENT_AREA_ROLES,
  type AgentDto,
  ASSIGNABLE_ROLES,
  ROLE_LABELS,
  type Role,
  type UserDto,
} from '@railivo/shared';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { CheckboxField, FormAlert, SelectField, SubmitButton, TextField } from '@/components/form';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveUserAction } from './actions';
import { TempPasswordField } from './temp-password';

const ROLE_HELP: Partial<Record<Role, string>> = {
  SUPER_ADMIN: 'Everything, including other admins',
  ADMIN: 'Settings, rates, users, cancelling bilties',
  OPS: 'Bilties, loads, masters; can view rates',
  AGENT: 'Agent area: bilties at their stations',
  WAREHOUSE_STAFF: 'Agent area, for station staff working for an agent',
};

export function UserForm({
  user,
  agents,
  canGrantSuperAdmin,
}: {
  user?: UserDto;
  agents: AgentDto[];
  canGrantSuperAdmin: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveUserAction.bind(null, user?.id ?? null),
    {},
  );
  const [roles, setRoles] = useState<Role[]>(user?.roles ?? ['OPS']);
  const needsAgent = roles.some((r) => AGENT_AREA_ROLES.includes(r));
  const options = ASSIGNABLE_ROLES.filter((r) => r !== 'SUPER_ADMIN' || canGrantSuperAdmin);

  return (
    <Card className="max-w-2xl p-6">
      <form action={action} className="space-y-5">
        <FormAlert state={state} />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField label="Name" name="name" state={state} defaultValue={user?.name} required />
          <TextField
            label="Email (used to log in)"
            name="email"
            type="email"
            state={state}
            defaultValue={user?.email}
            required
          />
          <TextField
            label="Mobile"
            name="phone"
            type="tel"
            state={state}
            defaultValue={user?.phone}
          />
        </div>

        <fieldset>
          <legend className="text-sm font-medium text-slate-700">Roles</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {options.map((role) => (
              <label
                key={role}
                className="flex items-start gap-2 rounded-md border border-slate-200 p-3 text-sm"
              >
                <input
                  type="checkbox"
                  name="roles"
                  value={role}
                  checked={roles.includes(role)}
                  onChange={(e) =>
                    setRoles(e.target.checked ? [...roles, role] : roles.filter((r) => r !== role))
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300"
                />
                <span>
                  <span className="font-medium text-slate-900">{ROLE_LABELS[role]}</span>
                  <span className="block text-xs text-slate-500">{ROLE_HELP[role]}</span>
                </span>
              </label>
            ))}
          </div>
          {state.fieldErrors?.roles ? (
            <p className="mt-1 text-sm text-red-600">{state.fieldErrors.roles}</p>
          ) : null}
        </fieldset>

        {needsAgent ? (
          <SelectField
            label="Works for agent"
            name="agentId"
            state={state}
            defaultValue={user?.agent?.id}
            emptyLabel="Choose the agent…"
            options={agents
              .filter((a) => a.isActive)
              .map((a) => ({
                value: a.id,
                label: `${a.name} (${a.stations.map((s) => s.code).join(', ') || 'no stations'})`,
              }))}
            hint="They will only see bilties at this agent's stations."
            required
          />
        ) : null}

        {user ? (
          <CheckboxField
            label="Active"
            name="isActive"
            defaultChecked={user.isActive}
            hint="Deactivating logs them out everywhere and stops them logging in."
          />
        ) : (
          <TempPasswordField error={state.fieldErrors?.password} />
        )}

        <div className="flex gap-2">
          <SubmitButton>{user ? 'Save user' : 'Add user'}</SubmitButton>
          <Link href="/admin/settings/users" className={buttonClass('secondary')}>
            Cancel
          </Link>
        </div>
        {user ? (
          <p className="text-xs text-slate-500">
            Changing roles or the agent logs the person out so the change applies straight away.
          </p>
        ) : null}
      </form>
    </Card>
  );
}
