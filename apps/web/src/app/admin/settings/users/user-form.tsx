'use client';

import {
  ACCESS_LEVEL_LABELS,
  type AccessRoleDto,
  type AgentDto,
  type BranchDto,
  effectivePermissions,
  FULL_ACCESS,
  NO_ACCESS,
  PERMISSION_AREA_INFO,
  PERMISSION_AREAS,
  type PermissionOverrides,
  type Permissions,
  type UserDto,
} from '@railivo/shared';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { CheckboxField, FormAlert, SelectField, SubmitButton, TextField } from '@/components/form';
import { PermissionGrid } from '@/components/permission-grid';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { saveUserAction } from './actions';
import { TempPasswordField } from './temp-password';

export interface UserFormProps {
  user?: UserDto;
  roles: AccessRoleDto[];
  agents: AgentDto[];
  branches: BranchDto[];
  /** About the person filling in the form. */
  actor: {
    isSuperAdmin: boolean;
    /** Per-user overrides need full access to users. */
    canOverride: boolean;
    permissions: Permissions;
    branchIds: string[];
  };
}

export function UserForm({ user, roles, agents, branches, actor }: UserFormProps) {
  const [state, action] = useActionState<FormState, FormData>(
    saveUserAction.bind(null, user?.id ?? null),
    {},
  );
  const [superAdmin, setSuperAdmin] = useState(user?.superAdmin ?? false);
  const [roleId, setRoleId] = useState(
    user?.accessRole?.id ?? roles.find((r) => r.builtInKey === 'OPS')?.id ?? roles[0]?.id ?? '',
  );
  const [overrides, setOverrides] = useState<PermissionOverrides>(user?.permissionOverrides ?? {});
  const [customise, setCustomise] = useState(
    Object.keys(user?.permissionOverrides ?? {}).length > 0,
  );
  const [branchIds, setBranchIds] = useState<string[]>(
    user?.branchIds ?? (actor.branchIds.length ? actor.branchIds : []),
  );

  const role = roles.find((r) => r.id === roleId);
  const isAgent = role?.kind === 'AGENT';
  const effective = superAdmin
    ? FULL_ACCESS
    : effectivePermissions(role?.permissions ?? NO_ACCESS, customise ? overrides : {});
  const max = actor.isSuperAdmin ? undefined : actor.permissions;
  // Branches the person filling in the form may give.
  const branchChoices = actor.branchIds.length
    ? branches.filter((b) => actor.branchIds.includes(b.id))
    : branches;

  return (
    <Card className="max-w-4xl p-6">
      <form action={action} className="space-y-6">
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
            hint="Also where their morning task digest goes, when Settings → Notifications has it on"
            state={state}
            defaultValue={user?.phone}
          />
        </div>

        <section className="space-y-4">
          <h2 className="font-semibold text-slate-900">Access</h2>
          {actor.isSuperAdmin ? (
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                name="superAdmin"
                checked={superAdmin}
                onChange={(e) => setSuperAdmin(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300"
              />
              <span>
                <span className="font-medium text-slate-900">Super admin</span>
                <span className="block text-xs text-slate-500">
                  Everything in every branch, including other super admins. Has no role.
                </span>
              </span>
            </label>
          ) : null}

          {superAdmin ? null : (
            <>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="accessRoleId"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Role <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="accessRoleId"
                    name="accessRoleId"
                    value={roleId}
                    onChange={(e) => setRoleId(e.target.value)}
                    required
                    className="mt-1 block w-full rounded-xl border border-slate-200 bg-white shadow-soft px-3 py-2 text-sm"
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                        {r.kind === 'AGENT' ? ' (agent area)' : ''}
                      </option>
                    ))}
                  </select>
                  {state.fieldErrors?.accessRoleId ? (
                    <p className="mt-1 text-sm text-red-600">{state.fieldErrors.accessRoleId}</p>
                  ) : null}
                  {role?.description ? (
                    <p className="mt-1 text-xs text-slate-500">{role.description}</p>
                  ) : null}
                </div>
                {isAgent ? (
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
                    hint="They will only see bilties and loads at this agent's stations."
                    required
                  />
                ) : null}
              </div>

              {isAgent ? null : (
                <fieldset>
                  <legend className="text-sm font-medium text-slate-700">Branches</legend>
                  <p className="text-xs text-slate-500">
                    {branchIds.length
                      ? 'Limited to the ticked branches.'
                      : 'All branches. Tick branches to limit this person to them.'}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {branchChoices.map((b) => (
                      <label
                        key={b.id}
                        className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          name="branchId"
                          value={b.id}
                          checked={branchIds.includes(b.id)}
                          onChange={(e) =>
                            setBranchIds(
                              e.target.checked
                                ? [...branchIds, b.id]
                                : branchIds.filter((id) => id !== b.id),
                            )
                          }
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        <span className="font-mono font-semibold">{b.code}</span>
                        <span className="text-slate-600">{b.name}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}

              {/* Someone who can't change overrides keeps the existing ones as they are. */}
              {actor.canOverride
                ? null
                : Object.entries(user?.permissionOverrides ?? {}).map(([area, level]) => (
                    <input key={area} type="hidden" name={`override.${area}`} value={level} />
                  ))}
              {actor.canOverride ? (
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={customise}
                      onChange={(e) => setCustomise(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    Customise permissions for this person
                  </label>
                  {customise ? (
                    <PermissionGrid
                      mode="override"
                      prefix="override"
                      value={overrides}
                      onChange={setOverrides}
                      roleLevels={role?.permissions}
                      max={max}
                    />
                  ) : null}
                </div>
              ) : null}
            </>
          )}

          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              What they will be able to do
            </p>
            <p className="mt-1 text-sm text-slate-700">
              {PERMISSION_AREAS.filter((a) => effective[a] !== 'NONE')
                .map(
                  (a) => `${PERMISSION_AREA_INFO[a].label}: ${ACCESS_LEVEL_LABELS[effective[a]]}`,
                )
                .join(' · ') || 'Nothing yet'}
            </p>
          </div>
        </section>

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
            Changing access logs the person out so the change applies straight away.
          </p>
        ) : null}
      </form>
    </Card>
  );
}
