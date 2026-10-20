'use client';

import {
  type AccessRoleDto,
  type PermissionOverrides,
  type Permissions,
  ROLE_KIND_LABELS,
  ROLE_KINDS,
} from '@railivo/shared';
import Link from 'next/link';
import { useActionState, useState, useTransition } from 'react';
import { FormAlert, SelectField, SubmitButton, TextField } from '@/components/form';
import { PermissionGrid } from '@/components/permission-grid';
import { buttonClass, Card } from '@/components/ui';
import type { FormState } from '@/lib/forms';
import { deleteRoleAction, saveRoleAction } from './actions';

export function RoleForm({
  role,
  max,
  readOnly,
  readOnlyReason,
}: {
  role?: AccessRoleDto;
  /** What the person editing has; higher levels are disabled. Undefined for super admins. */
  max?: Permissions;
  readOnly?: boolean;
  readOnlyReason?: string;
}) {
  const [state, action] = useActionState<FormState, FormData>(
    saveRoleAction.bind(null, role?.id ?? null),
    {},
  );
  const [permissions, setPermissions] = useState<PermissionOverrides>(role?.permissions ?? {});
  const [deleting, startDelete] = useTransition();
  const [deleteError, setDeleteError] = useState<string>();
  // Office/agent can't change once people have the role (agents need an agent link).
  const kindLocked = Boolean(role && (role.builtInKey || role.userCount > 0));

  return (
    <Card className="max-w-4xl p-6">
      <form action={action} className="space-y-5">
        <FormAlert state={state} />
        {readOnly ? (
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">
            {readOnlyReason ??
              'You can see this role but changing roles needs full access to users.'}
          </p>
        ) : null}
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Role name"
            name="name"
            state={state}
            defaultValue={role?.name}
            required
          />
          {kindLocked ? (
            <div className="text-sm">
              <input type="hidden" name="kind" value={role?.kind} />
              <p className="font-medium text-slate-700">Used by</p>
              <p className="mt-1 text-slate-900">{role ? ROLE_KIND_LABELS[role.kind] : ''}</p>
            </div>
          ) : (
            <SelectField
              label="Used by"
              name="kind"
              state={state}
              defaultValue={role?.kind ?? 'STAFF'}
              options={ROLE_KINDS.map((k) => ({ value: k, label: ROLE_KIND_LABELS[k] }))}
              hint="Agent roles log in to the agent area and are linked to an agent."
            />
          )}
          <TextField
            label="Description"
            name="description"
            state={state}
            defaultValue={role?.description}
            className="sm:col-span-2"
          />
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Permissions</p>
          <PermissionGrid
            mode="role"
            value={permissions}
            onChange={setPermissions}
            max={max}
            readOnly={readOnly}
          />
          <p className="mt-2 text-xs text-slate-500">
            Each level includes the ones before it. Greyed-out levels are more than you have
            yourself.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {readOnly ? null : <SubmitButton>{role ? 'Save role' : 'Create role'}</SubmitButton>}
          <Link href="/admin/settings/roles" className={buttonClass('secondary')}>
            {readOnly ? 'Back' : 'Cancel'}
          </Link>
          {role && !role.builtInKey && !readOnly ? (
            <button
              type="button"
              disabled={deleting || role.userCount > 0}
              title={role.userCount > 0 ? 'Move its users to another role first' : undefined}
              className={`${buttonClass('danger')} ml-auto`}
              onClick={() =>
                startDelete(async () => {
                  const result = await deleteRoleAction(role.id);
                  setDeleteError(result.error);
                })
              }
            >
              {deleting ? 'Deleting…' : 'Delete role'}
            </button>
          ) : null}
        </div>
        {deleteError ? <p className="text-sm text-red-700">{deleteError}</p> : null}
        {role && role.userCount > 0 && !readOnly ? (
          <p className="text-xs text-slate-500">
            Saving logs out the {role.userCount} {role.userCount === 1 ? 'person' : 'people'} with
            this role, so the new access applies straight away.
          </p>
        ) : null}
      </form>
    </Card>
  );
}
