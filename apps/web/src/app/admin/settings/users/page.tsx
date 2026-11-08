import {
  type BranchDto,
  PERMISSION_AREAS,
  type SecuritySettings,
  type UserDto,
} from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, LinkButton, PageHeader, Table, Td, Th } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { userCan } from '@/lib/session';
import { TwoStepRequirementForm } from './security-forms';

export const metadata: Metadata = { title: 'Users' };

export default async function UsersPage() {
  const [users, branches, canEdit, canFull, security] = await Promise.all([
    adminFetch<UserDto[]>('/users'),
    adminFetch<BranchDto[]>('/branches'),
    userCan('users', 'EDIT'),
    userCan('users', 'FULL'),
    adminFetch<SecuritySettings>('/settings/security'),
  ]);
  const branchCode = new Map(branches.map((b) => [b.id, b.code]));
  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Users"
        description={
          <>
            Staff and agent logins. What each person can do comes from their{' '}
            <Link href="/admin/settings/roles" className="font-medium text-brand-700">
              role
            </Link>
            , plus any changes made for them.
          </>
        }
        actions={
          canEdit ? <LinkButton href="/admin/settings/users/new">Add user</LinkButton> : null
        }
      />
      <div className="mb-4">
        <TwoStepRequirementForm required={security.twoStepRequired} canChange={canFull} />
      </div>
      <Table>
        <thead>
          <tr>
            <Th>Name</Th>
            <Th>Role</Th>
            <Th>Branches</Th>
            <Th>Agent</Th>
            <Th>Last login</Th>
            <Th>Status</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {users.map((u) => {
            const customised = PERMISSION_AREAS.some((a) => u.permissionOverrides[a]);
            return (
              <tr key={u.id}>
                <Td>
                  <p className="font-medium text-slate-900">{u.name}</p>
                  <p className="text-xs text-slate-500">{u.email}</p>
                </Td>
                <Td>
                  {u.superAdmin ? (
                    <Badge tone="blue">Super admin</Badge>
                  ) : (
                    (u.accessRole?.name ?? <span className="text-amber-700">No role</span>)
                  )}
                  {customised ? (
                    <span className="block text-xs text-amber-700">Customised</span>
                  ) : null}
                </Td>
                <Td className="font-mono text-xs">
                  {u.agent
                    ? '–'
                    : u.branchIds.length
                      ? u.branchIds.map((id) => branchCode.get(id) ?? '?').join(', ')
                      : 'All'}
                </Td>
                <Td>{u.agent?.name ?? '–'}</Td>
                <Td className="whitespace-nowrap">
                  {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('en-IN') : 'Never'}
                </Td>
                <Td>
                  {!u.isActive ? (
                    <Badge>Inactive</Badge>
                  ) : u.mustChangePassword ? (
                    <Badge tone="amber">Must set password</Badge>
                  ) : (
                    <Badge tone="green">Active</Badge>
                  )}
                  {u.twoStepEnabled ? (
                    <span className="mt-1 block text-xs text-green-700">Two-step on</span>
                  ) : null}
                </Td>
                <Td className="text-right">
                  <Link
                    href={`/admin/settings/users/${u.id}`}
                    className="font-medium text-brand-700 hover:underline"
                  >
                    {canEdit ? 'Edit' : 'View'}
                  </Link>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </div>
  );
}
