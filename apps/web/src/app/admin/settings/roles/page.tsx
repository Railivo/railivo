import {
  ACCESS_LEVEL_LABELS,
  type AccessRoleDto,
  PERMISSION_AREA_INFO,
  PERMISSION_AREAS,
  ROLE_KIND_LABELS,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { userCan } from '@/lib/session';

export const metadata: Metadata = { title: 'Roles' };

export default async function RolesPage() {
  const [roles, canEdit] = await Promise.all([
    adminFetch<AccessRoleDto[]>('/roles'),
    userCan('users', 'FULL'),
  ]);
  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Roles"
        description="What each kind of user can do. Change a role and everyone with it gets the new access at once (they log in again)."
        actions={
          canEdit ? <LinkButton href="/admin/settings/roles/new">New role</LinkButton> : null
        }
      />
      <Table>
        <thead>
          <tr>
            <Th>Role</Th>
            <Th>Uses</Th>
            <Th className="text-right">Users</Th>
            <Th>Access</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {roles.map((r) => (
            <tr key={r.id}>
              <Td>
                <p className="font-medium text-slate-900">
                  {r.name} {r.builtInKey ? <Badge>Standard</Badge> : null}
                </p>
                {r.description ? (
                  <p className="max-w-xs text-xs text-slate-500">{r.description}</p>
                ) : null}
              </Td>
              <Td className="whitespace-nowrap">{ROLE_KIND_LABELS[r.kind]}</Td>
              <Td className="text-right tabular-nums">{r.userCount}</Td>
              <Td>
                <p className="max-w-md text-xs text-slate-600">
                  {PERMISSION_AREAS.filter((a) => r.permissions[a] !== 'NONE')
                    .map(
                      (a) =>
                        `${PERMISSION_AREA_INFO[a].label}: ${ACCESS_LEVEL_LABELS[r.permissions[a]]}`,
                    )
                    .join(' · ') || 'No access'}
                </p>
              </Td>
              <Td className="text-right">
                <Link
                  href={`/admin/settings/roles/${r.id}`}
                  className="font-medium text-brand-700 hover:underline"
                >
                  {canEdit ? 'Edit' : 'View'}
                </Link>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <p className="mt-3 text-xs text-slate-500">
        Super admins always have full access and no role. Standard roles can be edited but not
        deleted.
      </p>
    </div>
  );
}
